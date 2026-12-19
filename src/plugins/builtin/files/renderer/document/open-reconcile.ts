import type { RendererPluginContext } from "@plugins/api/renderer.ts";
import type { FileStatResult } from "@shared/contracts/file.ts";
import type { FileDocumentLoader } from "./loader.ts";
import { getDocument } from "./store.ts";
import type { FilesDocumentSource } from "./types.ts";

interface ReconcilePass {
  pending?: "all" | Map<string, FilesDocumentSource>;
}

/**
 * Open-document sync backup when fs.watch drops events.
 *
 * - window focus / tab visible → immediate pass
 * - optional low-frequency pass uses **stat mtime/size only** (never content digest)
 *
 * Full content reload still goes through FileDocumentLoader.
 */
export const OPEN_DOCUMENT_RECONCILE_INTERVAL_MS = 15_000;

export class OpenDocumentReconciler {
  readonly #context: RendererPluginContext;
  readonly #getDocumentIds: () => ReadonlySet<string>;
  readonly #loader: Pick<FileDocumentLoader, "start">;
  #state: "active" | "stopped" | "disposed" = "active";
  #intervalId: ReturnType<typeof setInterval> | null = null;
  #inFlight: ReconcilePass | null = null;
  #removeFocus: (() => void) | null = null;
  #removeVisibility: (() => void) | null = null;

  constructor(input: {
    context: RendererPluginContext;
    getDocumentIds: () => ReadonlySet<string>;
    loader: Pick<FileDocumentLoader, "start">;
  }) {
    this.#context = input.context;
    this.#getDocumentIds = input.getDocumentIds;
    this.#loader = input.loader;
  }

  start(): void {
    if (this.#state === "disposed" || this.#intervalId !== null) {
      return;
    }
    this.#state = "active";
    const requestAll = () => {
      this.reconcileSoon();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        requestAll();
      }
    };
    window.addEventListener("focus", requestAll);
    document.addEventListener("visibilitychange", onVisibility);
    this.#removeFocus = () => window.removeEventListener("focus", requestAll);
    this.#removeVisibility = () =>
      document.removeEventListener("visibilitychange", onVisibility);
    this.#intervalId = setInterval(
      requestAll,
      OPEN_DOCUMENT_RECONCILE_INTERVAL_MS
    );
  }

  stop(): void {
    if (this.#state === "disposed") {
      return;
    }
    this.#state = "stopped";
    // A suspended stat must not start a load or drain its queue after resume.
    this.#inFlight = null;
    this.#removeFocus?.();
    this.#removeFocus = null;
    this.#removeVisibility?.();
    this.#removeVisibility = null;
    if (this.#intervalId !== null) {
      clearInterval(this.#intervalId);
      this.#intervalId = null;
    }
  }

  dispose(): void {
    this.stop();
    this.#state = "disposed";
  }

  /** Only focus, visibility, timer and resume request a full pass. */
  reconcileSoon(documentId?: string): void {
    if (this.#state !== "active") {
      return;
    }
    const pass = this.#inFlight;
    if (!pass) {
      this.#startPass(documentId);
      return;
    }
    if (documentId === undefined) {
      pass.pending = "all";
    } else if (pass.pending !== "all") {
      const document = getDocument(documentId);
      if (document?.source.kind === "disk") {
        pass.pending ??= new Map();
        pass.pending.set(document.id, document.source);
      }
    }
  }

  #startPass(target?: string | ReadonlyMap<string, FilesDocumentSource>): void {
    const pass: ReconcilePass = {};
    this.#inFlight = pass;
    const check =
      typeof target === "string"
        ? this.#reconcileOne(pass, target)
        : this.#reconcileMany(pass, target);
    check.finally(() => {
      if (this.#inFlight !== pass) {
        return;
      }
      this.#inFlight = null;
      if (pass.pending) {
        this.#startPass(pass.pending === "all" ? undefined : pass.pending);
      }
    });
  }

  async #reconcileMany(
    pass: ReconcilePass,
    targets?: ReadonlyMap<string, FilesDocumentSource>
  ): Promise<void> {
    const acquired = this.#getDocumentIds();
    const checks: Promise<void>[] = [];
    for (const id of targets?.keys() ?? acquired) {
      // A queued tab may have been released, moved, or closed and reopened.
      if (
        targets &&
        (!acquired.has(id) || getDocument(id)?.source !== targets.get(id))
      ) {
        continue;
      }
      checks.push(this.#reconcileOne(pass, id));
    }
    await Promise.all(checks);
  }

  async #reconcileOne(pass: ReconcilePass, documentId: string): Promise<void> {
    const document = getDocument(documentId);
    if (document?.source.kind !== "disk") {
      return;
    }
    let stat: FileStatResult;
    try {
      stat = await this.#context.files.stat({
        path: document.source.path,
        root: document.source.root,
      });
    } catch {
      return;
    }
    const latest = getDocument(documentId);
    if (this.#inFlight !== pass || latest?.source !== document.source) {
      return;
    }

    if (!stat.exists) {
      if (latest.hasBackingStore || latest.revision !== null) {
        this.#loader.start(latest.id, true);
      }
      return;
    }

    // Existence alone proves a deleted file returned, even with the original
    // mtime and size. The loader decides whether the buffer is protected.
    const conflict = latest.conflictDiskVersion;
    if (latest.deletedOnDisk || (conflict && !latest.dirty)) {
      this.#loader.start(latest.id, true);
      return;
    }
    // Compare with what we already read, without rebasing the next write.
    // Unknown metadata must not trigger repeated whole-document reads.
    const mtimeMs = conflict ? conflict.mtimeMs : latest.baseMtimeMs;
    const size = conflict ? conflict.size : latest.size;
    const mtimeChanged =
      mtimeMs !== null &&
      stat.mtimeMs !== null &&
      Math.abs(stat.mtimeMs - mtimeMs) > 0.5;
    const sizeChanged =
      size !== null && stat.size !== null && stat.size !== size;

    if (mtimeChanged || sizeChanged) {
      this.#loader.start(latest.id, true);
    }
  }
}
