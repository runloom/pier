import type { PierDirectoryLoadState } from "@pier/ui/file/tree.tsx";
import type { FileEntry } from "@shared/contracts/file.ts";

export function entriesByPath(
  entries: readonly FileEntry[]
): Map<string, FileEntry> {
  const result = new Map<string, FileEntry>();
  for (const entry of entries) {
    result.set(entry.path, entry);
  }
  return result;
}

function sameFileEntry(left: FileEntry, right: FileEntry): boolean {
  return (
    left.kind === right.kind &&
    left.path === right.path &&
    left.root === right.root
  );
}

export function setDirectoryState(
  states: ReadonlyMap<string, PierDirectoryLoadState>,
  path: string,
  state: PierDirectoryLoadState
): ReadonlyMap<string, PierDirectoryLoadState> {
  if (states.get(path) === state) {
    return states;
  }
  return new Map(states).set(path, state);
}

function isSamePathOrDescendant(entryPath: string, path: string): boolean {
  return entryPath === path || isDirectoryDescendant(entryPath, path);
}

function rewriteDescendantPath(
  entryPath: string,
  oldPath: string,
  newPath: string
): string {
  if (entryPath === oldPath) {
    return newPath;
  }
  return `${newPath}/${entryPath.slice(oldPath.length + 1)}`;
}

function isDirectoryDescendant(
  entryPath: string,
  directoryPath: string
): boolean {
  return directoryPath === "" || entryPath.startsWith(`${directoryPath}/`);
}

export function parentDirectoryPath(path: string): string | null {
  const slashIndex = path.lastIndexOf("/");
  return slashIndex < 0 ? null : path.slice(0, slashIndex);
}

export function hasAncestorInSet(
  path: string,
  paths: ReadonlySet<string>
): boolean {
  let parent = parentDirectoryPath(path);
  while (parent !== null) {
    if (paths.has(parent)) {
      return true;
    }
    parent = parentDirectoryPath(parent);
  }
  return false;
}

export function hasDescendantEntry(
  entries: ReadonlyMap<string, FileEntry> | ReadonlySet<string>,
  directoryPath: string
): boolean {
  const prefix = directoryPath === "" ? "" : `${directoryPath}/`;
  for (const entryPath of entries.keys()) {
    if (entryPath.startsWith(prefix)) {
      return true;
    }
  }
  return false;
}

/**
 * 单次遍历判断多个目录是否已有后代条目。
 *
 * 展开时检查已加载祖先，批量删除时检查受影响的父目录及在途请求。
 * 把待判目录放进集合，沿每条路径逐级标记命中的祖先。
 */
export function directoriesWithDescendantEntries(
  entries: ReadonlyMap<string, FileEntry> | ReadonlySet<string>,
  directoryPaths: Iterable<string>
): Set<string> {
  const pending = new Set(directoryPaths);
  if (pending.size <= 1) {
    // 单个父目录只需比较一次前缀，避免逐层切割所有无关路径。
    for (const path of pending) {
      if (!hasDescendantEntry(entries, path)) {
        pending.delete(path);
      }
    }
    return pending;
  }
  const found = new Set<string>();
  // 根目录 "" 的语义是「有任意条目」；空树时不算有后代。
  if (pending.has("")) {
    pending.delete("");
    if (entries.size > 0) {
      found.add("");
    }
  }
  if (pending.size === 0) {
    return found;
  }
  for (const entryPath of entries.keys()) {
    let candidate = entryPath;
    for (;;) {
      const slash = candidate.lastIndexOf("/");
      if (slash < 0) {
        break;
      }
      candidate = candidate.slice(0, slash);
      if (pending.has(candidate)) {
        found.add(candidate);
        pending.delete(candidate);
        if (pending.size === 0) {
          return found;
        }
      }
    }
  }
  return found;
}

function directChildPathWithinDirectory(
  directoryPath: string,
  entryPath: string
): string | null {
  if (!isDirectoryDescendant(entryPath, directoryPath)) {
    return null;
  }
  const start = directoryPath === "" ? 0 : directoryPath.length + 1;
  const slash = entryPath.indexOf("/", start);
  return slash < 0 ? entryPath : entryPath.slice(0, slash);
}

function shouldRemoveEntryOnDirectoryMerge(
  entryPath: string,
  branchRoot: string,
  directoryPath: string,
  loadedEntriesByPath: ReadonlyMap<string, FileEntry>
): boolean {
  if (
    !isDirectoryDescendant(entryPath, branchRoot) ||
    loadedEntriesByPath.has(entryPath)
  ) {
    return false;
  }
  // 紧凑链中间每层只有下一层这一个孩子。旧的旁支都应移除，只有末层
  // listing 中仍是目录的孩子才能保留其已展开的子树。
  const directChildPath = directChildPathWithinDirectory(
    directoryPath,
    entryPath
  );
  const directChild = directChildPath
    ? loadedEntriesByPath.get(directChildPath)
    : undefined;
  return directChildPath === null || directChild?.kind !== "directory";
}

export function pruneDirectoryStatesForMissingEntries(
  states: ReadonlyMap<string, PierDirectoryLoadState>,
  entries: ReadonlyMap<string, FileEntry>,
  directoryPath: string
): ReadonlyMap<string, PierDirectoryLoadState> {
  let nextStates: Map<string, PierDirectoryLoadState> | null = null;
  for (const statePath of states.keys()) {
    if (
      statePath === directoryPath ||
      !isDirectoryDescendant(statePath, directoryPath) ||
      entries.get(statePath)?.kind === "directory"
    ) {
      continue;
    }
    nextStates ??= new Map(states);
    nextStates.delete(statePath);
  }
  return nextStates ?? states;
}

export function markParentLoadedAfterChildAdd(
  states: ReadonlyMap<string, PierDirectoryLoadState>,
  path: string
): ReadonlyMap<string, PierDirectoryLoadState> {
  const parentPath = parentDirectoryPath(path);
  if (parentPath === null || states.get(parentPath) !== "empty") {
    return states;
  }
  return setDirectoryState(states, parentPath, "loaded");
}

export function markParentEmptyAfterChildRemove(
  states: ReadonlyMap<string, PierDirectoryLoadState>,
  entries: ReadonlyMap<string, FileEntry>,
  path: string
): ReadonlyMap<string, PierDirectoryLoadState> {
  const parentPath = parentDirectoryPath(path);
  if (
    parentPath === null ||
    states.get(parentPath) !== "loaded" ||
    hasDescendantEntry(entries, parentPath)
  ) {
    return states;
  }
  return setDirectoryState(states, parentPath, "empty");
}

export function mergeDirectoryEntries(
  previousEntries: ReadonlyMap<string, FileEntry>,
  directoryPath: string,
  loadedEntries: readonly FileEntry[],
  retainPaths?: ReadonlySet<string>,
  branchRoot = directoryPath
): ReadonlyMap<string, FileEntry> {
  const loadedEntriesByPath = entriesByPath(loadedEntries);
  let nextEntries: Map<string, FileEntry> | null = null;
  for (const entryPath of previousEntries.keys()) {
    if (retainPaths?.has(entryPath)) {
      continue;
    }
    if (
      shouldRemoveEntryOnDirectoryMerge(
        entryPath,
        branchRoot,
        directoryPath,
        loadedEntriesByPath
      )
    ) {
      nextEntries ??= new Map(previousEntries);
      nextEntries.delete(entryPath);
    }
  }
  for (const entry of loadedEntries) {
    const existingEntry = previousEntries.get(entry.path);
    const nextEntry =
      existingEntry && sameFileEntry(existingEntry, entry)
        ? existingEntry
        : entry;
    if (existingEntry !== nextEntry) {
      nextEntries ??= new Map(previousEntries);
      nextEntries.set(entry.path, nextEntry);
    }
  }
  return nextEntries ?? previousEntries;
}

export function addEntry(
  previousEntries: ReadonlyMap<string, FileEntry>,
  entry: FileEntry
): ReadonlyMap<string, FileEntry> {
  const existingEntry = previousEntries.get(entry.path);
  if (existingEntry && sameFileEntry(existingEntry, entry)) {
    return previousEntries;
  }
  return new Map(previousEntries).set(entry.path, entry);
}

function removeSubtrees<T>(
  previous: ReadonlyMap<string, T>,
  paths: ReadonlySet<string>
): Map<string, T> | undefined {
  let next: Map<string, T> | undefined;
  const single = paths.size === 1 ? paths.values().next().value : undefined;
  for (const path of previous.keys()) {
    const removed =
      single === undefined
        ? paths.has(path) || hasAncestorInSet(path, paths)
        : isSamePathOrDescendant(path, single);
    if (removed) {
      next ??= new Map(previous);
      next.delete(path);
    }
  }
  return next;
}

/** 整批删除共享一份副本，只在最终条目集合上判断各父目录是否已空。 */
export function removeEntrySubtrees(
  entries: ReadonlyMap<string, FileEntry>,
  states: ReadonlyMap<string, PierDirectoryLoadState>,
  paths: ReadonlySet<string>
) {
  const entriesByPath = removeSubtrees(entries, paths) ?? entries;
  let nextStates = removeSubtrees(states, paths);
  const parents = new Set<string>();
  for (const path of paths) {
    const parent = parentDirectoryPath(path);
    if (parent !== null && (nextStates ?? states).get(parent) === "loaded") {
      parents.add(parent);
    }
  }
  const populated = directoriesWithDescendantEntries(entriesByPath, parents);
  for (const parent of parents) {
    if (!populated.has(parent)) {
      nextStates ??= new Map(states);
      nextStates.set(parent, "empty");
    }
  }
  return { directoryStatesByPath: nextStates ?? states, entriesByPath };
}

export function moveEntrySubtree(
  previousEntries: ReadonlyMap<string, FileEntry>,
  oldPath: string,
  newPath: string
): ReadonlyMap<string, FileEntry> {
  let changed = false;
  const nextEntries = new Map<string, FileEntry>();
  for (const [entryPath, entry] of previousEntries) {
    if (!isSamePathOrDescendant(entryPath, oldPath)) {
      nextEntries.set(entryPath, entry);
      continue;
    }
    changed = true;
    const rewrittenPath = rewriteDescendantPath(entryPath, oldPath, newPath);
    nextEntries.set(rewrittenPath, { ...entry, path: rewrittenPath });
  }
  return changed ? nextEntries : previousEntries;
}

export function moveDirectoryStatesSubtree(
  previousStates: ReadonlyMap<string, PierDirectoryLoadState>,
  oldPath: string,
  newPath: string
): ReadonlyMap<string, PierDirectoryLoadState> {
  let changed = false;
  const nextStates = new Map<string, PierDirectoryLoadState>();
  for (const [statePath, state] of previousStates) {
    if (!isSamePathOrDescendant(statePath, oldPath)) {
      nextStates.set(statePath, state);
      continue;
    }
    changed = true;
    nextStates.set(rewriteDescendantPath(statePath, oldPath, newPath), state);
  }
  return changed ? nextStates : previousStates;
}
