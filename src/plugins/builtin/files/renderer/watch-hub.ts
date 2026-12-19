import type { RendererPluginContext } from "@plugins/api/renderer.ts";
import type {
  FileWatchCoverage,
  FileWatchEvent,
} from "@shared/contracts/file/watch.ts";

type FilesApi = RendererPluginContext["files"];

interface RootWatchEntry {
  coverage: FileWatchCoverage | null;
  dispose?: () => void;
  listeners: Set<{
    listener: (event: FileWatchEvent) => void;
    onCoverage: ((coverage: FileWatchCoverage | null) => void) | undefined;
  }>;
}

const TRAILING_SLASHES_PATTERN = /\/+$/;

function normalizeRoot(root: string): string {
  return root.replace(TRAILING_SLASHES_PATTERN, "");
}

/** 目录树和编辑器按根目录复用同一个底层文件监听。 */
export class FilesWatchHub {
  readonly #files: Pick<FilesApi, "watch">;
  readonly #roots = new Map<string, RootWatchEntry>();
  #disposed = false;

  constructor(files: Pick<FilesApi, "watch">) {
    this.#files = files;
  }

  subscribe(
    root: string,
    listener: (event: FileWatchEvent) => void,
    onCoverage?: (coverage: FileWatchCoverage | null) => void
  ): () => void {
    if (this.#disposed) {
      return () => undefined;
    }

    const key = normalizeRoot(root);
    let entry = this.#roots.get(key);
    if (!entry) {
      const current: RootWatchEntry = { coverage: null, listeners: new Set() };
      try {
        current.dispose = this.#files.watch(root, (event) => {
          if (event.coverage !== undefined) {
            current.coverage = event.coverage;
          }
          for (const subscriber of [...current.listeners]) {
            if (event.coverage !== undefined) {
              subscriber.onCoverage?.(event.coverage);
            }
            if (event.changes.length > 0) {
              subscriber.listener(event);
            }
          }
        });
      } catch (error) {
        console.error("[files] file watch unavailable:", error);
      }
      entry = current;
      this.#roots.set(key, entry);
    }

    const subscriber = { listener, onCoverage };
    entry.listeners.add(subscriber);
    // 编辑器可能早于目录树订阅。只回放监听状态，不重发文件变更。
    onCoverage?.(entry.coverage);
    let active = true;
    return () => {
      if (!active) {
        return;
      }
      active = false;
      const current = this.#roots.get(key);
      if (!current) {
        return;
      }
      current.listeners.delete(subscriber);
      if (current.listeners.size === 0) {
        current.dispose?.();
        this.#roots.delete(key);
      }
    };
  }

  dispose(): void {
    if (this.#disposed) {
      return;
    }
    this.#disposed = true;
    for (const entry of this.#roots.values()) {
      entry.dispose?.();
      entry.listeners.clear();
    }
    this.#roots.clear();
  }
}
