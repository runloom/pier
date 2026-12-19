import type { FileWatchEvent } from "@shared/contracts/file/watch.ts";
import { FILES_AUTO_SAVE_DELAY_MS } from "../../settings.ts";
import type { FileDocumentLoader } from "./loader.ts";
import type { FileDocumentPanelRegistry } from "./panel-registry.ts";
import { isSamePathOrDescendant } from "./paths.ts";
import { getDocument, listOpenDiskDocuments } from "./store.ts";
import type { FilesDocument } from "./types.ts";

export function bindDocumentLiveSync(input: {
  autoSaveEnabled: boolean;
  document: FilesDocument;
  lastContents: Map<string, string>;
  lastDirty: Map<string, boolean>;
  panelId: string | null | undefined;
  saveDocument: (documentId: string, panelId?: string) => Promise<unknown>;
  saveTimers: Map<string, ReturnType<typeof setTimeout>>;
  suspending: boolean;
}): void {
  input.lastContents.set(input.document.id, input.document.currentContents);
  input.lastDirty.set(input.document.id, input.document.dirty);
  scheduleDocumentAutoSave({
    autoSaveEnabled: input.autoSaveEnabled,
    document: input.document,
    panelId: input.panelId,
    saveDocument: input.saveDocument,
    saveTimers: input.saveTimers,
    suspending: input.suspending,
  });
}

export function scheduleDocumentAutoSave(input: {
  autoSaveEnabled: boolean;
  document: FilesDocument;
  panelId: string | null | undefined;
  saveDocument: (documentId: string, panelId?: string) => Promise<unknown>;
  saveTimers: Map<string, ReturnType<typeof setTimeout>>;
  suspending: boolean;
}): void {
  const { document } = input;
  clearDocumentAutoSaveTimer(input.saveTimers, document.id);
  if (
    input.suspending ||
    !(input.autoSaveEnabled && document.dirty) ||
    document.source.kind !== "disk" ||
    document.deletedOnDisk ||
    document.saveState === "saving"
  ) {
    return;
  }
  const timer = setTimeout(() => {
    input.saveTimers.delete(document.id);
    const latest = getDocument(document.id);
    if (
      !latest ||
      latest.deletedOnDisk ||
      latest.source.kind !== "disk" ||
      !latest.dirty
    ) {
      return;
    }
    input
      .saveDocument(document.id, input.panelId ?? undefined)
      .catch(() => undefined);
  }, FILES_AUTO_SAVE_DELAY_MS);
  input.saveTimers.set(document.id, timer);
}

export function clearDocumentAutoSaveTimer(
  saveTimers: Map<string, ReturnType<typeof setTimeout>>,
  documentId: string
): void {
  const timer = saveTimers.get(documentId);
  if (timer) {
    clearTimeout(timer);
    saveTimers.delete(documentId);
  }
}

export function clearAllDocumentAutoSaveTimers(
  saveTimers: Map<string, ReturnType<typeof setTimeout>>
): void {
  for (const timer of saveTimers.values()) {
    clearTimeout(timer);
  }
  saveTimers.clear();
}

/**
 * 哨兵触发的整树重新读取的最小间隔。
 *
 * `.` 哨兵来自 main 的轮询兜底，没有精确路径，只能把每个打开中的磁盘文档
 * 都重读一遍。文档大、打开多时这是每周期一次的整档读取；即便 main 已退避，
 * 这里也必须再兜一层，否则一次哨兵就能把主线程压满。
 */
export const FILES_DOCUMENT_SENTINEL_RELOAD_MIN_INTERVAL_MS = 15_000;

const lastSentinelReloadAtByRoot = new Map<string, number>();

/** 测试与根切换复用：丢弃某根的节流时间戳。 */
export function resetDocumentSentinelThrottle(root?: string): void {
  if (root === undefined) {
    lastSentinelReloadAtByRoot.clear();
    return;
  }
  lastSentinelReloadAtByRoot.delete(root);
}

/** Reload open disk documents affected by a file-watch event. */
export function reloadDocumentsForFileWatchEvent(input: {
  acquiredDocumentIds: ReadonlySet<string>;
  event: FileWatchEvent;
  loader: Pick<FileDocumentLoader, "start">;
  now?: number;
}): void {
  const sentinelOnly = input.event.changes.every(
    (change) => change.path === "."
  );
  const hasSentinel = input.event.changes.some((change) => change.path === ".");
  if (hasSentinel) {
    const now = input.now ?? Date.now();
    const last = lastSentinelReloadAtByRoot.get(input.event.root);
    if (
      last !== undefined &&
      now - last < FILES_DOCUMENT_SENTINEL_RELOAD_MIN_INTERVAL_MS
    ) {
      return;
    }
    lastSentinelReloadAtByRoot.set(input.event.root, now);
  }
  // 哨兵批次只表示「根下可能有变化」；同批里的真实路径已经覆盖了受影响文档，
  // 再按哨兵全量重读等于把每个打开文档都重来一遍。
  const paths = sentinelOnly
    ? []
    : input.event.changes
        .map((change) => change.path)
        .filter((path) => path !== ".");
  const reloadAll = sentinelOnly;
  for (const document of listOpenDiskDocuments()) {
    if (
      document.source.kind !== "disk" ||
      !input.acquiredDocumentIds.has(document.id)
    ) {
      continue;
    }
    if (reloadAll) {
      input.loader.start(document.id, true);
      continue;
    }
    const locatorPath = document.source.path;
    const affected = paths.some(
      (path) =>
        isSamePathOrDescendant(locatorPath, path) ||
        (document.canonicalPath !== null &&
          isSamePathOrDescendant(document.canonicalPath, path))
    );
    if (!affected) {
      continue;
    }
    input.loader.start(document.id, true);
  }
}

/**
 * dirty→clean with a retained disk snapshot (edit→undo after external write):
 * schedule one reload so clean buffers adopt disk without waiting for another
 * fs event. Level-triggering is avoided by the caller passing wasDirty.
 */
export function maybeAdoptDiskAfterDirtyCleared(input: {
  documentId: string;
  loader: Pick<FileDocumentLoader, "start">;
  suspending: boolean;
  wasDirty: boolean;
}): void {
  if (input.suspending || !input.wasDirty) {
    return;
  }
  const document = getDocument(input.documentId);
  if (
    document?.source.kind === "disk" &&
    (document.diskConflict || document.conflictDiskVersion) &&
    !document.dirty
  ) {
    input.loader.start(document.id, true);
  }
}

export function handleDocumentStoreChangeForLiveSync(input: {
  autoSaveEnabled: boolean;
  lastContents: Map<string, string>;
  lastDirty: Map<string, boolean>;
  loader: Pick<FileDocumentLoader, "start">;
  panelDocumentIds: ReadonlySet<string>;
  panelIdForDocument: (documentId: string) => string | null;
  saveDocument: (documentId: string, panelId?: string) => Promise<unknown>;
  saveTimers: Map<string, ReturnType<typeof setTimeout>>;
  suspending: boolean;
}): void {
  for (const documentId of input.panelDocumentIds) {
    const document = getDocument(documentId);
    if (!document) {
      continue;
    }
    const previousContents = input.lastContents.get(document.id);
    const wasDirty = input.lastDirty.get(document.id) === true;
    input.lastContents.set(document.id, document.currentContents);
    input.lastDirty.set(document.id, document.dirty);
    if (document.deletedOnDisk || !document.dirty) {
      clearDocumentAutoSaveTimer(input.saveTimers, document.id);
      if (!document.deletedOnDisk) {
        maybeAdoptDiskAfterDirtyCleared({
          documentId: document.id,
          loader: input.loader,
          suspending: input.suspending,
          wasDirty,
        });
      }
    } else if (previousContents !== document.currentContents) {
      scheduleDocumentAutoSave({
        autoSaveEnabled: input.autoSaveEnabled,
        document,
        panelId: input.panelIdForDocument(document.id),
        saveDocument: input.saveDocument,
        saveTimers: input.saveTimers,
        suspending: input.suspending,
      });
    }
  }
}

export function scheduleAllDirtyDocumentsForLiveSync(input: {
  autoSaveEnabled: boolean;
  panelDocumentIds: ReadonlySet<string>;
  panelIdForDocument: (documentId: string) => string | null;
  saveDocument: (documentId: string, panelId?: string) => Promise<unknown>;
  saveTimers: Map<string, ReturnType<typeof setTimeout>>;
  suspending: boolean;
}): void {
  for (const documentId of input.panelDocumentIds) {
    const document = getDocument(documentId);
    if (document?.dirty) {
      scheduleDocumentAutoSave({
        autoSaveEnabled: input.autoSaveEnabled,
        document,
        panelId: input.panelIdForDocument(document.id),
        saveDocument: input.saveDocument,
        saveTimers: input.saveTimers,
        suspending: input.suspending,
      });
    }
  }
}

export function handleFileWatchForLiveSync(input: {
  event: FileWatchEvent;
  loader: Pick<FileDocumentLoader, "start">;
  markReloadAfterSuspend: () => void;
  panels: Pick<FileDocumentPanelRegistry, "documentIdsForRoot">;
  suspending: boolean;
}): void {
  if (input.suspending) {
    input.markReloadAfterSuspend();
    return;
  }
  reloadDocumentsForFileWatchEvent({
    acquiredDocumentIds: input.panels.documentIdsForRoot(input.event.root),
    event: input.event,
    loader: input.loader,
  });
}
