import { PIER } from "@shared/ipc-channels.ts";
import { createLogger } from "@shared/logger.ts";
import { powerMonitor } from "electron";
import type { AppWindow } from "./app-window.ts";
import { RENDERER_FORCE_CRASH_LINK_MS } from "./renderer-failure-diagnostics.ts";

const log = createLogger("renderer.failure");
const PROBE_INTERVAL_MS = 5000;
const PROBE_TIMEOUT_MS = 4000;
const FINAL_PROBE_MS = 2000;

interface LivenessOptions {
  isContentVisible(): boolean;
  isQuitting(): boolean;
  /** Only an explicit Reload decision returns an incident id. */
  onHang(signal: AbortSignal): Promise<string | null>;
  onReload(incidentId: string): boolean;
  onReloadFailure(
    signal: AbortSignal,
    incidentId: string
  ): Promise<string | null>;
  rearmBoot(): void;
  window: AppWindow;
}

/**
 * Electron filters unresponsive while our debugger is attached. Chromium also
 * emits responsive on hide. Only a round trip through the current main frame
 * proves that its JS thread can run. Two probes queue behind a hang, plus
 * one last check for each explicit reload attempt.
 */
export function installRendererLiveness({
  isContentVisible,
  isQuitting,
  onHang,
  onReload,
  onReloadFailure,
  rearmBoot,
  window,
}: LivenessOptions): { stop(): void } {
  const { host, webContents } = window;
  const windowId = window.id;
  let ipc: Electron.IpcMain | null = null;
  let suspended = false;
  let locked = false;
  let sheetOpen = false;
  let sequence = 0;
  let pending: number | null = null;
  let timeout: NodeJS.Timeout | undefined;
  let incident: AbortController | null = null;

  const foreground = () =>
    ipc !== null &&
    !suspended &&
    !locked &&
    !isQuitting() &&
    !window.isDestroyed() &&
    !webContents.isDestroyed() &&
    !window.isMinimized() &&
    host.isVisible() &&
    window.isFocused();

  function cancel(): void {
    clearTimeout(timeout);
    pending = null;
    incident?.abort();
    incident = null;
  }

  function arm(): void {
    cancel();
    if (!foreground()) return;
    timeout = setTimeout(begin, PROBE_INTERVAL_MS);
    timeout.unref();
  }

  function sendProbe(delay: number, missed: () => void): void {
    const id = ++sequence;
    pending = id;
    const deadline = Date.now() + delay;
    try {
      webContents.send(PIER.RENDERER_PING, id);
    } catch (error) {
      log.warn("renderer-probe-send-failed", { error, windowId });
      arm();
      return;
    }
    timeout = setTimeout(() => {
      if (pending !== id) return;
      // A delayed main timer (sleep, debugger, busy host) is not evidence
      // against the renderer. Give queued IPC a fresh observation window.
      if (!foreground() || Date.now() - deadline > PROBE_TIMEOUT_MS) {
        arm();
        return;
      }
      missed();
    }, delay);
    timeout.unref();
  }

  function investigate(): void {
    const pid = webContents.getOSProcessId();
    if (!pid) {
      arm();
      return;
    }
    const controller = new AbortController();
    incident = controller;
    const { signal } = controller;
    function failed(error: unknown): void {
      if (signal.aborted) return;
      log.error("unresponsive-handler-failed", { error, windowId });
      arm();
    }
    function confirm(incidentId: string | null): void {
      if (signal.aborted) return;
      if (!incidentId) {
        arm();
        return;
      }
      sendProbe(FINAL_PROBE_MS, () => {
        if (pid !== webContents.getOSProcessId()) {
          arm();
          return;
        }
        const retry = () => {
          if (signal.aborted) return;
          if (!foreground() || pid !== webContents.getOSProcessId()) {
            arm();
            return;
          }
          onReloadFailure(signal, incidentId).then(confirm).catch(failed);
        };
        const sent = onReload(incidentId);
        // Electron can report process loss synchronously. A missing exit event
        // must not strand a frozen window or implicitly authorize another kill.
        if (signal.aborted) return;
        if (!sent) {
          retry();
          return;
        }
        timeout = setTimeout(retry, RENDERER_FORCE_CRASH_LINK_MS);
        timeout.unref();
      });
    }
    onHang(signal).then(confirm).catch(failed);
  }

  function begin(): void {
    if (pending !== null || !foreground()) return;
    if (!isContentVisible()) {
      arm();
      return;
    }
    clearTimeout(timeout);
    sendProbe(PROBE_TIMEOUT_MS, () => {
      sendProbe(PROBE_TIMEOUT_MS, investigate);
    });
  }

  function acknowledge(event: Electron.IpcMainEvent, id: unknown): void {
    if (
      pending === null ||
      id !== pending ||
      event.senderFrame !== webContents.mainFrame
    )
      return;
    if (incident) log.info("renderer-responsive", { windowId });
    arm();
  }

  const suspend = () => {
    suspended = true;
    cancel();
  };
  const resume = () => {
    suspended = false;
    arm();
  };
  const lock = () => {
    locked = true;
    cancel();
  };
  const unlock = () => {
    locked = false;
    arm();
  };

  function stop(): void {
    cancel();
    if (!ipc) return;
    ipc.off(PIER.RENDERER_PONG, acknowledge);
    ipc = null;
    suspended = false;
    locked = false;
    powerMonitor.off("suspend", suspend);
    powerMonitor.off("resume", resume);
    powerMonitor.off("lock-screen", lock);
    powerMonitor.off("unlock-screen", unlock);
  }

  webContents.on("did-start-navigation", (event) => {
    if (!event.isMainFrame || event.isSameDocument) return;
    stop();
    // Reload from the menu or DevTools also needs a fresh boot deadline.
    // Explicit recovery already armed it before calling loadFile/loadURL.
    if (
      isContentVisible() &&
      !event.url.startsWith("data:") &&
      event.url !== "about:blank"
    ) {
      rearmBoot();
    }
  });
  webContents.on("did-navigate", (_event, url) => {
    if (!url || url === "about:blank" || url.startsWith("data:")) return;
    ipc = webContents.ipc;
    ipc.on(PIER.RENDERER_PONG, acknowledge);
    powerMonitor.on("suspend", suspend);
    powerMonitor.on("resume", resume);
    powerMonitor.on("lock-screen", lock);
    powerMonitor.on("unlock-screen", unlock);
    arm();
  });
  webContents.on("unresponsive", begin);
  webContents.once("destroyed", stop);
  host.on("hide", cancel);
  host.on("minimize", cancel);
  // A macOS sheet temporarily becomes the key window. Do not dismiss the
  // recovery choice on its own focus transition. The final deadline still
  // requires the host to be focused after the sheet is gone.
  host.on("sheet-begin", () => {
    sheetOpen = true;
  });
  host.on("sheet-end", () => {
    sheetOpen = false;
  });
  host.on("blur", () => {
    if (!sheetOpen) cancel();
  });
  host.on("show", arm);
  host.on("restore", arm);
  host.on("focus", () => {
    if (pending === null) arm();
  });
  return { stop };
}
