import {
  getFilesTreeSnapshot,
  getPendingFilesTreeDirectoryLoad,
  getPendingFilesTreeRootLoad,
  loadFilesTreeDirectoryWithDiscovery,
  reloadFilesTreeRoot,
} from "./store.ts";
import type { FilesTreeList } from "./visibility.ts";

export async function refreshFilesTreeRootAfterPendingLoad(
  root: string,
  list: FilesTreeList,
  fallbackError: string
): Promise<void> {
  const activeLoad = getPendingFilesTreeRootLoad(root);
  if (activeLoad) {
    await activeLoad;
  }
  await reloadFilesTreeRoot(root, list, fallbackError);
}

export async function refreshFilesTreeDirectoryAfterPendingLoad(
  root: string,
  path: string,
  list: FilesTreeList
): Promise<boolean> {
  const activeLoad = getPendingFilesTreeDirectoryLoad(root, path);
  if (activeLoad) {
    await activeLoad.catch(() => undefined);
  }
  if (
    getFilesTreeSnapshot(root).entriesByPath.get(path)?.kind !== "directory"
  ) {
    return false;
  }
  const { applied, result } = await loadFilesTreeDirectoryWithDiscovery(
    root,
    path,
    list
  );
  return applied && result.ok;
}
