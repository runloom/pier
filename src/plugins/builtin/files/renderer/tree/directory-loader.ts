import type { PierDirectoryLoadState } from "@pier/ui/file/tree.tsx";
import type { FileEntry } from "@shared/contracts/file.ts";
import {
  mergeDirectoryEntries,
  pruneDirectoryStatesForMissingEntries,
} from "./store-ops.ts";
import type { FilesTreeList } from "./visibility.ts";

const MAX_COMPACT_DIRECTORY_DEPTH = 64;

export interface LoadedDirectoryListing {
  entries: readonly FileEntry[];
  path: string;
}

export interface LoadedDirectoryBranch {
  error?: unknown;
  failedPath?: string;
  listings: readonly LoadedDirectoryListing[];
}

export interface MergedDirectoryBranch {
  directoryStatesByPath: ReadonlyMap<string, PierDirectoryLoadState>;
  entriesByPath: ReadonlyMap<string, FileEntry>;
}

export async function loadCompactDirectoryBranch(options: {
  isKnownLoaded: (path: string) => boolean;
  list: FilesTreeList;
  path: string;
  root: string;
}): Promise<LoadedDirectoryBranch> {
  const listings: LoadedDirectoryListing[] = [];
  let currentPath = options.path;
  try {
    for (let depth = 0; depth < MAX_COMPACT_DIRECTORY_DEPTH; depth += 1) {
      const entries = await options.list(options.root, { path: currentPath });
      listings.push({ entries, path: currentPath });
      const onlyChild = entries.length === 1 ? entries[0] : undefined;
      if (
        onlyChild?.kind !== "directory" ||
        options.isKnownLoaded(onlyChild.path)
      ) {
        break;
      }
      currentPath = onlyChild.path;
    }
    return { listings };
  } catch (error) {
    return { error, failedPath: currentPath, listings };
  }
}

export function mergeLoadedDirectoryBranch(options: {
  branch: LoadedDirectoryBranch;
  directoryStatesByPath: ReadonlyMap<string, PierDirectoryLoadState>;
  entriesByPath: ReadonlyMap<string, FileEntry>;
  retainPaths: ReadonlySet<string>;
}): MergedDirectoryBranch {
  const { listings, failedPath } = options.branch;
  const first = listings[0];
  const last = listings.at(-1);
  let entriesByPath = options.entriesByPath;
  let states = options.directoryStatesByPath;
  if (first && last) {
    // 整条紧凑链是一次展开，合并与裁剪各走一次全表，避免每层复制整树。
    entriesByPath = mergeDirectoryEntries(
      entriesByPath,
      last.path,
      first === last ? last.entries : listings.flatMap((item) => item.entries),
      options.retainPaths,
      first.path
    );
    states = pruneDirectoryStatesForMissingEntries(
      states,
      entriesByPath,
      first.path
    );
  }

  let nextStates: Map<string, PierDirectoryLoadState> | undefined;
  function setState(path: string, state: PierDirectoryLoadState): void {
    if ((nextStates ?? states).get(path) !== state) {
      nextStates ??= new Map(states);
      nextStates.set(path, state);
    }
  }
  for (const listing of listings) {
    const hasVisibleChildren =
      listing.entries.length > 0 ||
      [...options.retainPaths].some(
        (retainPath) =>
          retainPath === listing.path ||
          listing.path === "" ||
          retainPath.startsWith(`${listing.path}/`)
      );
    setState(listing.path, hasVisibleChildren ? "loaded" : "empty");
  }
  if (failedPath !== undefined) {
    setState(failedPath, "error");
  }
  return { directoryStatesByPath: nextStates ?? states, entriesByPath };
}
