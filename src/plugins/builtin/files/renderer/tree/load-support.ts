import type { PierDirectoryLoadState } from "@pier/ui/file/tree.tsx";
import type { FileEntry } from "@shared/contracts/file.ts";
import { listPendingCreatePaths } from "./registry.ts";
import {
  directoriesWithDescendantEntries,
  hasAncestorInSet,
} from "./store-ops.ts";

export type FilesTreeDirectoryLoadResult =
  | { ok: true }
  | { error: unknown; ok: false };

export interface FilesTreeDirectoryLoadDetails {
  /** A successful list can still be discarded after a path mutation. */
  applied: boolean;
  discoveredDirectoryPaths: readonly string[];
  result: FilesTreeDirectoryLoadResult;
}

/** Only listings applied during this uninterrupted watch may be reused. */
export interface FilesTreeWatch {
  excludes: ReadonlySet<string>;
  listed: WeakSet<FileEntry>;
  rootListed: boolean;
}

export interface FilesTreeSnapshot {
  directoryStatesByPath: ReadonlyMap<string, PierDirectoryLoadState>;
  entriesByPath: ReadonlyMap<string, FileEntry>;
  rootError: string | null;
  /** 根加载失败是否为 EPERM（TCC），UI 在 macOS 上展示「打开系统设置」引导。 */
  rootErrorFolderAccessBlocked: boolean;
  rootLoaded: boolean;
  rootLoading: boolean;
}

export function pendingRetainPathSet(root: string): ReadonlySet<string> {
  return new Set(listPendingCreatePaths(root));
}

export function toFilesTreeErrorMessage(
  error: unknown,
  fallback: string
): string {
  return error instanceof Error && error.message.length > 0
    ? error.message
    : fallback;
}

export function invalidateSupersededDirectoryLoads(
  activePaths: Iterable<string>,
  generations: Map<string, number>,
  entries: ReadonlyMap<string, FileEntry>,
  refreshedDirectoryPath: string
): void {
  for (const path of activePaths) {
    const isWithinRefresh =
      refreshedDirectoryPath === "" ||
      path === refreshedDirectoryPath ||
      path.startsWith(`${refreshedDirectoryPath}/`);
    if (isWithinRefresh && entries.get(path)?.kind !== "directory") {
      generations.set(path, (generations.get(path) ?? 0) + 1);
    }
  }
}

export function invalidateDirectoryLoadsIntersectingPaths(
  active: ReadonlyMap<string, Promise<FilesTreeDirectoryLoadDetails>>,
  generations: Map<string, number>,
  changedPaths: ReadonlySet<string>
): void {
  if (active.size === 0) {
    return;
  }
  const ancestors = directoriesWithDescendantEntries(
    changedPaths,
    active.keys()
  );
  for (const path of active.keys()) {
    if (
      ancestors.has(path) ||
      changedPaths.has(path) ||
      hasAncestorInSet(path, changedPaths)
    ) {
      generations.set(path, (generations.get(path) ?? 0) + 1);
    }
  }
}
