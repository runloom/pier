import type { PierDirectoryLoadState } from "@pier/ui/file/tree.tsx";
import type { FileWatchCoverage } from "@shared/contracts/file/watch.ts";
import type { FileEntry } from "@shared/contracts/file.ts";
import { startFilesPhase } from "../hang-breadcrumb.ts";
import {
  loadCompactDirectoryBranch,
  mergeLoadedDirectoryBranch,
} from "./directory-loader.ts";
import {
  type FilesTreeDirectoryLoadDetails,
  type FilesTreeDirectoryLoadResult,
  type FilesTreeSnapshot,
  type FilesTreeWatch,
  invalidateDirectoryLoadsIntersectingPaths,
  invalidateSupersededDirectoryLoads,
  pendingRetainPathSet,
} from "./load-support.ts";
import { beginFilesTreeRootLoad } from "./root-loader.ts";
import {
  addEntry,
  directoriesWithDescendantEntries,
  hasDescendantEntry,
  markParentEmptyAfterChildRemove,
  markParentLoadedAfterChildAdd,
  moveDirectoryStatesSubtree,
  moveEntrySubtree,
  removeEntrySubtrees,
  setDirectoryState,
} from "./store-ops.ts";
import type { FilesTreeList } from "./visibility.ts";

type Listener = () => void;

export type {
  FilesTreeDirectoryLoadDetails,
  FilesTreeDirectoryLoadResult,
} from "./load-support.ts";

interface FilesTreeSession {
  directoryLoadGenerations: Map<string, number>;
  directoryLoadPromises: Map<string, Promise<FilesTreeDirectoryLoadDetails>>;
  listeners: Set<Listener>;
  rootLoadGeneration: number;
  rootLoadPromise: Promise<void> | null;
  snapshot: FilesTreeSnapshot;
  visibilityPredicate: ((path: string) => boolean) | null;
  watch: FilesTreeWatch | null;
}

const EMPTY_SNAPSHOT: FilesTreeSnapshot = {
  directoryStatesByPath: new Map(),
  entriesByPath: new Map(),
  rootError: null,
  rootErrorFolderAccessBlocked: false,
  rootLoaded: false,
  rootLoading: false,
};

const sessions = new Map<string, FilesTreeSession>();

function createSession(): FilesTreeSession {
  return {
    directoryLoadGenerations: new Map(),
    directoryLoadPromises: new Map(),
    listeners: new Set(),
    rootLoadPromise: null,
    rootLoadGeneration: 0,
    snapshot: EMPTY_SNAPSHOT,
    visibilityPredicate: null,
    watch: null,
  };
}

function sessionForRoot(root: string): FilesTreeSession {
  const existingSession = sessions.get(root);
  if (existingSession) {
    return existingSession;
  }

  const session = createSession();
  sessions.set(root, session);
  return session;
}

function emit(session: FilesTreeSession): void {
  for (const listener of session.listeners) {
    listener();
  }
}

function emitSnapshotIfChanged(
  session: FilesTreeSession,
  next: Pick<FilesTreeSnapshot, "directoryStatesByPath" | "entriesByPath">
): void {
  if (
    next.entriesByPath === session.snapshot.entriesByPath &&
    next.directoryStatesByPath === session.snapshot.directoryStatesByPath
  ) {
    return;
  }
  session.snapshot = { ...session.snapshot, ...next };
  emit(session);
}

function invalidateLoadsForPathMutation(
  session: FilesTreeSession,
  paths: ReadonlySet<string>
): void {
  invalidateDirectoryLoadsIntersectingPaths(
    session.directoryLoadPromises,
    session.directoryLoadGenerations,
    paths
  );
  if (session.rootLoadPromise) {
    session.rootLoadGeneration += 1;
  }
}

export function getFilesTreeSnapshot(root: string | null): FilesTreeSnapshot {
  if (!root) {
    return EMPTY_SNAPSHOT;
  }
  return sessionForRoot(root).snapshot;
}

export function setFilesTreeWatchCoverage(
  root: string,
  coverage: FileWatchCoverage | null
): void {
  sessionForRoot(root).watch = coverage && {
    excludes: new Set(coverage.excludes),
    listed: new WeakSet(),
    rootListed: false,
  };
}

export function getFilesTreeWatch(root: string): FilesTreeWatch | null {
  return sessionForRoot(root).watch;
}

export function subscribeFilesTreeSession(
  root: string | null,
  listener: Listener
): () => void {
  if (!root) {
    return () => undefined;
  }

  const session = sessionForRoot(root);
  session.listeners.add(listener);
  return () => {
    session.listeners.delete(listener);
  };
}

function beginRootLoad(
  root: string,
  list: FilesTreeList,
  fallbackError: string,
  force: boolean
): Promise<void> {
  const session = sessionForRoot(root);
  return beginFilesTreeRootLoad(
    session,
    root,
    list,
    fallbackError,
    force,
    () => emit(session),
    (path) => loadFilesTreeDirectory(root, path, list)
  );
}

export function loadFilesTreeRoot(
  root: string,
  list: FilesTreeList,
  fallbackError: string
): Promise<void> {
  return beginRootLoad(root, list, fallbackError, false);
}

export function reloadFilesTreeRoot(
  root: string,
  list: FilesTreeList,
  fallbackError: string
): Promise<void> {
  return beginRootLoad(root, list, fallbackError, true);
}

export function getPendingFilesTreeRootLoad(
  root: string
): Promise<void> | null {
  return sessionForRoot(root).rootLoadPromise;
}

export async function loadFilesTreeDirectory(
  root: string,
  path: string,
  list: FilesTreeList
): Promise<FilesTreeDirectoryLoadResult> {
  return (await loadFilesTreeDirectoryWithDiscovery(root, path, list)).result;
}

export function getPendingFilesTreeDirectoryLoad(
  root: string,
  path: string
): Promise<FilesTreeDirectoryLoadDetails> | undefined {
  return sessionForRoot(root).directoryLoadPromises.get(path);
}

export async function loadFilesTreeDirectoryWithDiscovery(
  root: string,
  path: string,
  list: FilesTreeList
): Promise<FilesTreeDirectoryLoadDetails> {
  const session = sessionForRoot(root);
  if (list.isPathVisible) {
    session.visibilityPredicate = (candidatePath) =>
      list.isPathVisible?.(root, candidatePath) ?? true;
  }
  const activeLoad = session.directoryLoadPromises.get(path);
  if (activeLoad) {
    return await activeLoad;
  }

  const loadPromise = loadFilesTreeDirectoryBranch(session, root, path, list);
  session.directoryLoadPromises.set(path, loadPromise);
  try {
    return await loadPromise;
  } finally {
    if (session.directoryLoadPromises.get(path) === loadPromise) {
      session.directoryLoadPromises.delete(path);
    }
  }
}

async function loadFilesTreeDirectoryBranch(
  session: FilesTreeSession,
  root: string,
  path: string,
  list: FilesTreeList
): Promise<FilesTreeDirectoryLoadDetails> {
  const loadGeneration = session.directoryLoadGenerations.get(path) ?? 0;
  const watch = session.watch;
  const priorState = session.snapshot.directoryStatesByPath.get(path);
  // 只有已列过的目录需要检查旧版空占位。首次展开不扫描整棵树，热刷新
  // 有子项时也不为不会发布的 loading 快照复制目录状态表。
  if (
    priorState !== "loading" &&
    ((priorState !== "loaded" && priorState !== "empty") ||
      !hasDescendantEntry(session.snapshot.entriesByPath, path))
  ) {
    session.snapshot = {
      ...session.snapshot,
      directoryStatesByPath: setDirectoryState(
        session.snapshot.directoryStatesByPath,
        path,
        "loading"
      ),
    };
    emit(session);
  }

  const branch = await loadCompactDirectoryBranch({
    isKnownLoaded: (candidatePath) => {
      const state = session.snapshot.directoryStatesByPath.get(candidatePath);
      return state === "loaded" || state === "empty";
    },
    list,
    path,
    root,
  });
  const end = startFilesPhase("tree-refresh");
  try {
    const discoveredDirectoryPaths: string[] = [];
    for (const listing of branch.listings) {
      for (const entry of listing.entries) {
        if (entry.kind === "directory") {
          discoveredDirectoryPaths.push(entry.path);
        }
      }
    }
    const result: FilesTreeDirectoryLoadResult =
      branch.failedPath === undefined
        ? { ok: true }
        : { error: branch.error, ok: false };
    if ((session.directoryLoadGenerations.get(path) ?? 0) !== loadGeneration) {
      if (session.snapshot.directoryStatesByPath.get(path) === "loading") {
        const hasDescendant = hasDescendantEntry(
          session.snapshot.entriesByPath,
          path
        );
        session.snapshot = {
          ...session.snapshot,
          directoryStatesByPath: setDirectoryState(
            session.snapshot.directoryStatesByPath,
            path,
            hasDescendant ? "loaded" : "unloaded"
          ),
        };
        emit(session);
      }
      return { applied: false, discoveredDirectoryPaths, result };
    }
    const next = mergeLoadedDirectoryBranch({
      branch,
      directoryStatesByPath: session.snapshot.directoryStatesByPath,
      entriesByPath: session.snapshot.entriesByPath,
      retainPaths: pendingRetainPathSet(root),
    });
    invalidateSupersededDirectoryLoads(
      session.directoryLoadPromises.keys(),
      session.directoryLoadGenerations,
      next.entriesByPath,
      path
    );
    if (watch && watch === session.watch) {
      for (const listing of branch.listings) {
        const directory = next.entriesByPath.get(listing.path);
        if (directory?.kind === "directory") {
          watch.listed.add(directory);
        }
      }
    }
    emitSnapshotIfChanged(session, next);
    return { applied: true, discoveredDirectoryPaths, result };
  } finally {
    end();
  }
}

export function addFilesTreeEntry(root: string, entry: FileEntry): void {
  const session = sessionForRoot(root);
  if (session.visibilityPredicate?.(entry.path) === false) {
    return;
  }
  const entriesByPath = addEntry(session.snapshot.entriesByPath, entry);
  let directoryStatesByPath = markParentLoadedAfterChildAdd(
    session.snapshot.directoryStatesByPath,
    entry.path
  );
  if (entry.kind === "directory") {
    directoryStatesByPath = setDirectoryState(
      directoryStatesByPath,
      entry.path,
      "empty"
    );
  }
  emitSnapshotIfChanged(session, { directoryStatesByPath, entriesByPath });
}

export function ensureAncestorDirectoryEntries(
  root: string,
  relativePath: string
): void {
  const segments = relativePath.split("/").filter(Boolean);
  if (segments.length <= 1) {
    return;
  }
  const session = sessionForRoot(root);
  const { entriesByPath, directoryStatesByPath } = session.snapshot;
  let nextEntries: Map<string, FileEntry> | undefined;
  let nextStates: Map<string, PierDirectoryLoadState> | undefined;
  const ancestors = segments
    .slice(1)
    .map((_, offset) => segments.slice(0, offset + 1).join("/"));
  // 搜索会对每个命中调用本方法。仅在已列过的目录缺少已知孩子时检查空占位。
  const possibleStubs = new Set<string>();
  for (const [index, path] of ancestors.entries()) {
    if (
      directoryStatesByPath.get(path) === "loaded" &&
      !entriesByPath.has(ancestors[index + 1] ?? relativePath)
    ) {
      possibleStubs.add(path);
    }
  }
  const populated = directoriesWithDescendantEntries(
    entriesByPath,
    possibleStubs
  );
  for (const ancestorPath of ancestors) {
    if (session.visibilityPredicate?.(ancestorPath) === false) {
      continue;
    }
    if (!entriesByPath.has(ancestorPath)) {
      nextEntries ??= new Map(entriesByPath);
      nextEntries.set(ancestorPath, {
        kind: "directory",
        path: ancestorPath,
        root,
      });
    }
    // Never mark ancestors as "loaded" here — that blocks PierFileTree lazy
    // expand (`onLoadDirectory` only runs for unloaded/error). Callers that
    // need real children must `loadFilesTreeDirectory` (see path-query
    // materialize). Stubs stay unloaded so expand still fetches contents.
    const state = directoryStatesByPath.get(ancestorPath);
    if (
      state == null ||
      (possibleStubs.has(ancestorPath) && !populated.has(ancestorPath))
    ) {
      nextStates ??= new Map(directoryStatesByPath);
      nextStates.set(ancestorPath, "unloaded");
    }
  }
  emitSnapshotIfChanged(session, {
    directoryStatesByPath: nextStates ?? directoryStatesByPath,
    entriesByPath: nextEntries ?? entriesByPath,
  });
}

export function removeFilesTreeEntry(root: string, path: string): void {
  removeFilesTreeEntries(root, new Set([path]));
}

export function removeFilesTreeEntries(
  root: string,
  paths: ReadonlySet<string>
): void {
  const session = sessionForRoot(root);
  invalidateLoadsForPathMutation(session, paths);
  const next = removeEntrySubtrees(
    session.snapshot.entriesByPath,
    session.snapshot.directoryStatesByPath,
    paths
  );
  emitSnapshotIfChanged(session, next);
}

export function moveFilesTreeEntry(
  root: string,
  oldPath: string,
  newPath: string
): void {
  const session = sessionForRoot(root);
  if (session.visibilityPredicate?.(newPath) === false) {
    invalidateLoadsForPathMutation(session, new Set([newPath]));
    removeFilesTreeEntry(root, oldPath);
    return;
  }
  invalidateLoadsForPathMutation(session, new Set([oldPath, newPath]));
  const entriesByPath = moveEntrySubtree(
    session.snapshot.entriesByPath,
    oldPath,
    newPath
  );
  const movedDirectoryStatesByPath = moveDirectoryStatesSubtree(
    session.snapshot.directoryStatesByPath,
    oldPath,
    newPath
  );
  const sourceParentUpdatedStates = markParentEmptyAfterChildRemove(
    movedDirectoryStatesByPath,
    entriesByPath,
    oldPath
  );
  let directoryStatesByPath = markParentLoadedAfterChildAdd(
    sourceParentUpdatedStates,
    newPath
  );
  const movedEntry = entriesByPath.get(newPath);
  if (movedEntry?.kind === "directory") {
    const prior = directoryStatesByPath.get(newPath);
    if (prior === "loading") {
      directoryStatesByPath = setDirectoryState(
        directoryStatesByPath,
        newPath,
        "unloaded"
      );
    } else if (prior == null || prior === "unloaded") {
      directoryStatesByPath = setDirectoryState(
        directoryStatesByPath,
        newPath,
        "empty"
      );
    }
  }
  emitSnapshotIfChanged(session, { directoryStatesByPath, entriesByPath });
}

export function clearFilesTreeStore(): void {
  sessions.clear();
}
