import type { RendererHangBreadcrumb } from "@shared/contracts/diagnostics/hang-breadcrumb.ts";
import { sanitizeHangBreadcrumbFields } from "@shared/contracts/diagnostics/hang-breadcrumb.ts";

/**
 * Files-plugin hang trail. Must not import host renderer (depcruise) and must
 * not call preload globals (builtin package boundary). Host binds a sink at boot
 * (see renderer main) that forwards into the host hang runtime.
 */
type HangBreadcrumbSink = (payload: RendererHangBreadcrumb) => void;

let sink: HangBreadcrumbSink | null = null;
let lastDedupeKey = "";

type FilesPhase =
  | "editor-mount"
  | "editor-destroy"
  | "document-sync"
  | "minimap-prepare"
  | "tree-refresh";
const phaseTimes = new Map<FilesPhase, number>();
const PHASE_INTERVAL_MS = 500;
const skipped = () => undefined;

/** Synchronous work only. Flush the start before blocking and bound IPC even
 * under a highlight/refresh loop. Never emit contents or absolute file paths. */
export function startFilesPhase(
  phase: FilesPhase,
  options?: { path?: string | undefined; mode?: "source"; panelId?: string }
): () => void {
  if (!sink) return skipped;
  const start = performance.now();
  const previous = phaseTimes.get(phase);
  if (previous !== undefined && start - previous < PHASE_INTERVAL_MS)
    return skipped;
  phaseTimes.set(phase, start);
  const crumb = {
    detail: `files:${phase}`,
    kind: "mark" as const,
    ...options,
  };
  noteFilesHangBreadcrumb({ ...crumb, phase: "start" });
  return () => {
    noteFilesHangBreadcrumb({
      ...crumb,
      phase: "end",
      elapsedMs: Math.min(120_000, Math.round(performance.now() - start)),
    });
  };
}

/** Host installs once at renderer boot; returns unbind. */
export function installFilesHangBreadcrumbSink(
  next: HangBreadcrumbSink
): () => void {
  phaseTimes.clear();
  lastDedupeKey = "";
  sink = next;
  return () => {
    if (sink === next) {
      sink = null;
    }
  };
}

export function noteFilesHangBreadcrumb(payload: RendererHangBreadcrumb): void {
  try {
    const crumb = sanitizeHangBreadcrumbFields(payload);
    const key = [
      crumb.kind,
      crumb.phase ?? "",
      crumb.detail ?? "",
      crumb.path ?? "",
      crumb.panelId ?? "",
    ].join("|");
    if (key === lastDedupeKey) {
      return;
    }
    lastDedupeKey = key;
    sink?.(crumb);
  } catch {
    // never throw from diagnostics
  }
}
