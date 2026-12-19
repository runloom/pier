import type { RendererPluginContext } from "@plugins/api/renderer.ts";
import type { FilesWatchHub } from "../watch-hub.ts";
import { getFilesTreeSnapshot, setFilesTreeWatchCoverage } from "./store.ts";
import type { FilesTreeList } from "./visibility.ts";
import { applyFilesTreeWatchEvent } from "./watch-events.ts";

const activeWatchers = new Map<string, () => void>();
const TRAILING_SLASHES_PATTERN = /\/+$/;

function normalizeRoot(root: string): string {
  return root.replace(TRAILING_SLASHES_PATTERN, "");
}

export function ensureFilesTreeWatch(
  context: RendererPluginContext,
  watchHub: FilesWatchHub,
  root: string,
  list: FilesTreeList
): void {
  const key = normalizeRoot(root);
  if (activeWatchers.has(key)) {
    return;
  }

  const t = (messageKey: string, fallback: string) =>
    context.i18n.t(messageKey, undefined, fallback);
  const unsubscribe = watchHub.subscribe(
    root,
    (event) => {
      const snapshot = getFilesTreeSnapshot(root);
      if (!(snapshot.rootLoaded || snapshot.rootLoading)) {
        return;
      }
      applyFilesTreeWatchEvent(
        root,
        event,
        list,
        t("panel.loadError.fallback", "Failed to load files")
      );
    },
    (coverage) => setFilesTreeWatchCoverage(root, coverage)
  );
  activeWatchers.set(key, () => {
    unsubscribe();
    setFilesTreeWatchCoverage(root, null);
  });
}

export function clearFilesTreeWatchers(): void {
  for (const unsubscribe of activeWatchers.values()) {
    unsubscribe();
  }
  activeWatchers.clear();
}
