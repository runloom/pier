import { setTimeout as delay } from "node:timers/promises";
import { resolveUiLocale } from "@shared/i18n/locales.ts";
import { RENDERER_HANG_COPY } from "@shared/i18n/renderer-recovery.ts";
import type { Logger } from "@shared/logger.ts";
import { app, dialog, type WebContents } from "electron";
import { getHangBreadcrumbsForDiagnostics } from "../ipc/renderer-hang-breadcrumb-store.ts";
import { readPreferences } from "../state/preferences.ts";
import type { AppWindow } from "./app-window.ts";
import {
  type RendererFailureDiagnosticSnapshot,
  type RendererFailureIncidentTracker,
  rendererFailureLogCtx,
} from "./renderer-failure-diagnostics.ts";
import {
  type CaptureRendererHangSampleInput,
  captureRendererHangSample,
  findRendererProcessMetric,
  type RendererHangSampleResult,
  type RendererProcessMetricSnapshot,
} from "./renderer-hang-capture.ts";
import {
  captureRendererHangStack,
  getRendererHangDebugger,
  type RendererHangStackCapture,
} from "./renderer-hang-debugger.ts";

const WAIT_BEFORE_REMINDER_MS = 60_000;

interface UnresponsiveHandlerDeps {
  captureHangSample?(
    input: CaptureRendererHangSampleInput
  ): Promise<RendererHangSampleResult>;
  captureHangStack?(
    webContents: WebContents
  ): Promise<RendererHangStackCapture>;
  incidents: RendererFailureIncidentTracker;
  log: Logger;
  snapshotFor(): RendererFailureDiagnosticSnapshot;
  window: AppWindow;
}

/** Keep the native sheet cancellable even when the app document is wedged. */
async function requestReload(
  window: AppWindow,
  signal: AbortSignal,
  incidentId: string,
  failed = false
): Promise<string | null> {
  const language = await readPreferences().then(
    (preferences) => preferences.language,
    () => undefined
  );
  const copy = RENDERER_HANG_COPY[resolveUiLocale(language, [app.getLocale()])];
  while (!signal.aborted) {
    const { response } = await dialog.showMessageBox(window.host, {
      buttons: [copy.wait, failed ? copy.retry : copy.reload],
      cancelId: 0,
      defaultId: 0,
      detail: copy.detail,
      message: failed ? copy.failed : copy.message,
      noLink: true,
      signal,
      type: failed ? "error" : "warning",
    });
    if (signal.aborted) break;
    if (response === 1) return incidentId;
    // Keep the same probe and evidence. Waiting never schedules a crash.
    await delay(WAIT_BEFORE_REMINDER_MS, undefined, { signal, ref: false });
  }
  return null;
}

export function createUnresponsiveHandler({
  captureHangSample = captureRendererHangSample,
  captureHangStack = captureRendererHangStack,
  incidents,
  log,
  snapshotFor,
  window,
}: UnresponsiveHandlerDeps) {
  const windowId = window.id;
  async function onHang(signal: AbortSignal): Promise<string | null> {
    const incident = incidents.beginUnresponsive();
    const { incidentId } = incident;
    const snapshot = snapshotFor();
    const hangBreadcrumbs = getHangBreadcrumbsForDiagnostics(windowId);
    let rendererMetrics: RendererProcessMetricSnapshot | null = null;
    try {
      rendererMetrics = findRendererProcessMetric(
        app.getAppMetrics(),
        snapshot.rendererOsPid
      );
    } catch {
      // The diagnostic record remains useful without process metrics.
    }
    log.error(
      "renderer-unresponsive",
      rendererFailureLogCtx(incident, snapshot, undefined, {
        hangBreadcrumbCount: hangBreadcrumbs.length,
        hangBreadcrumbs,
        ...(rendererMetrics === null ? {} : { rendererMetrics }),
      })
    );

    // Sample before pausing V8 so the native trace shows the actual workload.
    const sample = await captureHangSample({
      diagnosticsDir: snapshot.diagnosticsDir,
      incidentId,
      pid: snapshot.rendererOsPid,
    });
    log.error("renderer-hang-sample", {
      incidentId,
      ok: sample.ok,
      ...(sample.file === null ? {} : { file: sample.file }),
      ...(sample.reason === undefined ? {} : { reason: sample.reason }),
      ...(sample.error === undefined ? {} : { error: sample.error }),
      windowId,
    });
    if (signal.aborted) return null;

    const stack: RendererHangStackCapture = await captureHangStack(
      window.webContents
    ).catch(() => ({ frames: [], ok: false, reason: "unavailable" }));
    const memorySample = getRendererHangDebugger(
      window.webContents
    )?.getLastMemorySample();
    log.error("renderer-hang-stack", {
      incidentId,
      ok: stack.ok,
      ...(stack.ok ? { frames: stack.frames } : { reason: stack.reason }),
      ...(memorySample ? { rendererMemory: memorySample } : {}),
      windowId,
    });
    if (signal.aborted) return null;
    return await requestReload(window, signal, incidentId);
  }

  function onReload(incidentId: string): boolean {
    // Only reached after consent and a final unanswered probe. Link before
    // calling Electron in case render-process-gone is emitted synchronously.
    incidents.markForceCrashAttempt(incidentId);
    try {
      window.webContents.forcefullyCrashRenderer();
      log.error("renderer-force-crash", { incidentId, windowId });
      return true;
    } catch (error) {
      incidents.clearPendingForceCrash();
      log.error("force-crash-failed", { error, incidentId, windowId });
      return false;
    }
  }

  function onReloadFailure(signal: AbortSignal, incidentId: string) {
    incidents.clearPendingForceCrash();
    return requestReload(window, signal, incidentId, true);
  }

  return { onHang, onReload, onReloadFailure };
}
