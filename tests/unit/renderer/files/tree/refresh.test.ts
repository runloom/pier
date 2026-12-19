import type { RendererPluginContext } from "@plugins/api/renderer.ts";
import { cancelInlineCreate } from "@plugins/builtin/files/renderer/tree/create.ts";
import type { FilesTreeSnapshot } from "@plugins/builtin/files/renderer/tree/load-support.ts";
import {
  clearFileTreeSidebarCache,
  registerPendingCreate,
} from "@plugins/builtin/files/renderer/tree/registry.ts";
import { ensureFilesTreeAncestorsLoaded } from "@plugins/builtin/files/renderer/tree/reveal.ts";
import {
  addFilesTreeEntry,
  clearFilesTreeStore,
  ensureAncestorDirectoryEntries,
  getFilesTreeSnapshot,
  loadFilesTreeDirectory,
  loadFilesTreeRoot,
  reloadFilesTreeRoot,
  removeFilesTreeEntries,
  setFilesTreeWatchCoverage,
  subscribeFilesTreeSession,
} from "@plugins/builtin/files/renderer/tree/store.ts";
import type { FilesTreeList } from "@plugins/builtin/files/renderer/tree/visibility.ts";
import {
  clearFilesTreeWatchers,
  ensureFilesTreeWatch,
} from "@plugins/builtin/files/renderer/tree/watch.ts";
import {
  applyFilesTreeWatchEvent,
  resetFilesTreeSentinelThrottle,
} from "@plugins/builtin/files/renderer/tree/watch-events.ts";
import { FilesWatchHub } from "@plugins/builtin/files/renderer/watch-hub.ts";
import type { FileEntry } from "@shared/contracts/file.ts";
import { afterEach, describe, expect, it, vi } from "vitest";

const ROOT = "/tree-refresh";
const FALLBACK = "Failed to load files";

function file(path: string): FileEntry {
  return { kind: "file", path, root: ROOT };
}

function directory(path: string): FileEntry {
  return { kind: "directory", path, root: ROOT };
}

function listings(entries: Record<string, FileEntry[]>) {
  return vi.fn<FilesTreeList>((_root, options) =>
    Promise.resolve(entries[options?.path ?? ""] ?? [])
  );
}

function snapshot() {
  return getFilesTreeSnapshot(ROOT);
}

afterEach(() => {
  clearFilesTreeWatchers();
  resetFilesTreeSentinelThrottle();
  vi.useRealTimers();
  clearFilesTreeStore();
  clearFileTreeSidebarCache();
});

describe("Files tree watch batches", () => {
  it("publishes the deletion set atomically and lists a changed parent only once", async () => {
    vi.useFakeTimers();
    const removed = Array.from({ length: 32 }, (_, i) => file(`src/${i}.ts`));
    const keep = file("src/lib-extra/keep.ts");
    const list = listings({
      "": [directory("src")],
      src: [directory("src/lib"), directory("src/lib-extra"), ...removed],
      "src/lib": [file("src/lib/a.ts")],
      "src/lib-extra": [keep],
    });
    await loadFilesTreeRoot(ROOT, list, FALLBACK);
    await loadFilesTreeDirectory(ROOT, "src", list);
    await loadFilesTreeDirectory(ROOT, "src/lib", list);
    await loadFilesTreeDirectory(ROOT, "src/lib-extra", list);
    const before = snapshot();
    const publications: FilesTreeSnapshot[] = [];
    subscribeFilesTreeSession(ROOT, () => publications.push(snapshot()));
    const refresh = listings({ src: [directory("src/lib-extra")] });

    applyFilesTreeWatchEvent(
      ROOT,
      {
        changes: [
          { kind: "changed", path: "src" },
          { kind: "deleted", path: "src/lib/a.ts" },
          { kind: "deleted", path: "src/lib" },
          { kind: "deleted", path: "src/lib" },
          ...removed.map(({ path }) => ({ kind: "deleted" as const, path })),
        ],
        root: ROOT,
      },
      refresh,
      FALLBACK
    );

    expect(publications).toHaveLength(1);
    expect([...snapshot().entriesByPath.keys()]).toEqual([
      "src",
      "src/lib-extra",
      keep.path,
    ]);
    expect(snapshot().entriesByPath.get(keep.path)).toBe(keep);
    expect(snapshot().directoryStatesByPath.has("src/lib")).toBe(false);
    expect(snapshot().directoryStatesByPath.get("src")).toBe("loaded");
    expect(before.entriesByPath.has("src/lib/a.ts")).toBe(true);
    expect(before.directoryStatesByPath.get("src/lib")).toBe("loaded");
    await vi.advanceTimersByTimeAsync(0);
    expect(refresh).toHaveBeenCalledOnce();
    expect(refresh).toHaveBeenCalledWith(ROOT, { path: "src" });
  });

  it("refreshes a changed parent again if cancelling a create discarded its first listing", async () => {
    vi.useFakeTimers();
    const initial = listings({
      "": [directory("src")],
      src: [file("src/old.ts")],
    });
    await loadFilesTreeRoot(ROOT, initial, FALLBACK);
    await loadFilesTreeDirectory(ROOT, "src", initial);
    const placeholderPath = "src/untitled.ts";
    registerPendingCreate({
      kind: "file",
      openAfter: false,
      placeholderPath,
      root: ROOT,
    });
    addFilesTreeEntry(ROOT, file(placeholderPath));
    const pending = Promise.withResolvers<FileEntry[]>();
    const refresh = listings({ src: [file("src/new.ts")] }).mockReturnValueOnce(
      pending.promise
    );
    applyFilesTreeWatchEvent(
      ROOT,
      {
        root: ROOT,
        changes: [
          { kind: "changed", path: "src" },
          { kind: "created", path: "src/new.ts" },
        ],
      },
      refresh,
      FALLBACK
    );
    expect(refresh).toHaveBeenCalledOnce();
    cancelInlineCreate(ROOT, placeholderPath);
    pending.resolve([file("src/old.ts"), file(placeholderPath)]);
    await vi.advanceTimersByTimeAsync(0);
    expect(refresh).toHaveBeenCalledTimes(2);
    expect([...snapshot().entriesByPath.keys()]).toEqual(["src", "src/new.ts"]);
  });

  it("keeps the directory change when the first parent list fails", async () => {
    vi.useFakeTimers();
    const list = listings({
      "": [directory("src")],
      src: [file("src/old.ts")],
    });
    await loadFilesTreeRoot(ROOT, list, FALLBACK);
    await loadFilesTreeDirectory(ROOT, "src", list);
    const refresh = listings({
      src: [file("src/new.ts")],
    }).mockRejectedValueOnce(new Error("unavailable"));
    applyFilesTreeWatchEvent(
      ROOT,
      {
        root: ROOT,
        changes: [
          { kind: "created", path: "src/new.ts" },
          { kind: "changed", path: "src" },
        ],
      },
      refresh,
      FALLBACK
    );
    await vi.advanceTimersByTimeAsync(0);
    expect(snapshot().directoryStatesByPath.get("src")).toBe("loaded");
    expect(snapshot().entriesByPath.has("src/new.ts")).toBe(true);
  });

  it("marks one deleted selection's parent empty despite similarly prefixed siblings", async () => {
    const list = listings({
      "": [directory("src-extra"), directory("src")],
      "src-extra": [file("src-extra/keep.ts")],
      src: [file("src/a.ts"), file("src/b.ts")],
    });
    await loadFilesTreeRoot(ROOT, list, FALLBACK);
    await loadFilesTreeDirectory(ROOT, "src-extra", list);
    await loadFilesTreeDirectory(ROOT, "src", list);
    removeFilesTreeEntries(ROOT, new Set(["src/a.ts", "src/b.ts"]));
    expect(snapshot().directoryStatesByPath.get("src")).toBe("empty");
    expect(snapshot().directoryStatesByPath.get("src-extra")).toBe("loaded");
    expect(snapshot().entriesByPath.has("src-extra/keep.ts")).toBe(true);
  });

  it("settles empty parents together and rejects stale listings without losing a sibling load", async () => {
    vi.useFakeTimers();
    const roots = [directory("src"), directory("src2"), directory("docs")];
    const list = listings({
      "": [...roots, file("old.md")],
      docs: [file("docs/a"), file("docs/b")],
      src: [directory("src/drop"), file("src/old")],
      "src/drop": [directory("src/drop/sub"), file("src/drop/old")],
    });
    await loadFilesTreeRoot(ROOT, list, FALLBACK);
    await loadFilesTreeDirectory(ROOT, "src", list);
    await loadFilesTreeDirectory(ROOT, "src/drop", list);
    await loadFilesTreeDirectory(ROOT, "docs", list);
    const root = Promise.withResolvers<FileEntry[]>();
    const parent = Promise.withResolvers<FileEntry[]>();
    const descendant = Promise.withResolvers<FileEntry[]>();
    const sibling = Promise.withResolvers<FileEntry[]>();
    const pending = [
      reloadFilesTreeRoot(ROOT, () => root.promise, FALLBACK),
      loadFilesTreeDirectory(ROOT, "src", () => parent.promise),
      loadFilesTreeDirectory(ROOT, "src/drop/sub", () => descendant.promise),
      loadFilesTreeDirectory(ROOT, "src2", () => sibling.promise),
    ];
    const seen: FilesTreeSnapshot[] = [];
    subscribeFilesTreeSession(ROOT, () => seen.push(snapshot()));
    applyFilesTreeWatchEvent(
      ROOT,
      {
        changes: ["src/drop", "src/old", "docs/a", "docs/b", "old.md"].map(
          (path) => ({ kind: "deleted" as const, path })
        ),
        root: ROOT,
      },
      listings({ "": roots }),
      FALLBACK
    );
    expect(seen[0]?.directoryStatesByPath.get("src")).toBe("empty");
    expect(seen[0]?.directoryStatesByPath.get("docs")).toBe("empty");
    descendant.resolve([file("src/drop/sub/ghost")]);
    parent.resolve([file("src/old")]);
    root.resolve([...roots, file("old.md")]);
    sibling.resolve([file("src2/new")]);
    await Promise.all(pending);
    await vi.advanceTimersByTimeAsync(0);

    for (const current of seen) {
      expect(current.entriesByPath.has("src/drop/sub/ghost")).toBe(false);
      expect(current.directoryStatesByPath.has("src/drop/sub")).toBe(false);
      expect(current.entriesByPath.has("src/old")).toBe(false);
      expect(current.entriesByPath.has("old.md")).toBe(false);
    }
    expect(snapshot().entriesByPath.has("src2/new")).toBe(true);
    expect(snapshot().directoryStatesByPath.get("src")).toBe("empty");
    expect(snapshot().directoryStatesByPath.get("docs")).toBe("empty");
  });
});

describe("Files tree expansion and selection", () => {
  it("removes obsolete compact-chain siblings but keeps pending creates and expanded terminal children", async () => {
    const list = listings({
      "": [directory("src")],
      src: [directory("src/a")],
      "src/a": [directory("src/a/b")],
      "src/a/b": [directory("src/a/b/keep"), file("src/a/b/replaced")],
    });
    await loadFilesTreeRoot(ROOT, list, FALLBACK);
    for (const path of [
      "src/old/index.ts",
      "src/a/old/index.ts",
      "src/a/b/replaced/index.ts",
      "src/a/b/keep/index.ts",
    ]) {
      ensureAncestorDirectoryEntries(ROOT, path);
      addFilesTreeEntry(ROOT, file(path));
    }
    const placeholderPath = "src/a/draft.ts";
    registerPendingCreate({
      kind: "file",
      openAfter: false,
      placeholderPath,
      root: ROOT,
    });
    addFilesTreeEntry(ROOT, file(placeholderPath));
    const before = snapshot();
    await loadFilesTreeDirectory(ROOT, "src", list);
    const { entriesByPath, directoryStatesByPath } = snapshot();
    for (const removed of ["src/old", "src/a/old", "src/a/b/replaced"]) {
      expect(entriesByPath.has(`${removed}/index.ts`)).toBe(false);
      expect(directoryStatesByPath.has(removed)).toBe(false);
    }
    expect(entriesByPath.get("src/a/b/replaced")?.kind).toBe("file");
    for (const kept of [placeholderPath, "src/a/b/keep/index.ts"]) {
      expect(entriesByPath.get(kept)).toBe(before.entriesByPath.get(kept));
    }
    for (const loaded of ["src", "src/a", "src/a/b"]) {
      expect(directoryStatesByPath.get(loaded)).toBe("loaded");
    }
  });

  it("keeps descendants of the unread tail when a compact listing fails", async () => {
    const list = listings({
      "": [directory("a")],
      a: [directory("a/b")],
      "a/b": [directory("a/b/c")],
    });
    await loadFilesTreeRoot(ROOT, list, FALLBACK);
    ensureAncestorDirectoryEntries(ROOT, "a/b/c/keep.ts");
    addFilesTreeEntry(ROOT, file("a/b/c/keep.ts"));
    const failure = new Error("folder unavailable");
    const result = await loadFilesTreeDirectory(ROOT, "a", (root, options) =>
      options?.path === "a/b/c" ? Promise.reject(failure) : list(root, options)
    );
    expect(result).toEqual({ error: failure, ok: false });
    expect(snapshot().entriesByPath.has("a/b/c/keep.ts")).toBe(true);
    expect(snapshot().directoryStatesByPath.get("a/b")).toBe("loaded");
    expect(snapshot().directoryStatesByPath.get("a/b/c")).toBe("error");
  });

  it("reuses a fully listed path on active-file switches while explicit reveal refreshes it", async () => {
    setFilesTreeWatchCoverage(ROOT, { excludes: [] });
    const path = "src/sub/a.ts";
    const list = listings({
      "": [directory("src")],
      src: [directory("src/sub")],
      "src/sub": [file(path), file("src/sub/b.ts")],
    });
    await loadFilesTreeRoot(ROOT, list, FALLBACK);
    await loadFilesTreeDirectory(ROOT, "src", list);
    const refresh = listings({
      src: [directory("src/sub")],
      "src/sub": [file(path), file("src/sub/new.ts")],
    });
    const target = { list: refresh, path, root: ROOT };
    await ensureFilesTreeAncestorsLoaded({
      ...target,
      fallbackError: FALLBACK,
      intent: "active-file",
    });
    expect(refresh).not.toHaveBeenCalled();
    await ensureFilesTreeAncestorsLoaded(target);
    expect(snapshot().entriesByPath.has("src/sub/new.ts")).toBe(true);
    expect(snapshot().entriesByPath.has("src/sub/b.ts")).toBe(false);
  });

  it.each([
    "dist",
    "coverage",
    ".next",
    "dist-electron",
    "node_modules",
    ".git",
    ".DS_Store",
    "generated",
  ])("re-lists visible files under an excluded %s segment", async (segment) => {
    setFilesTreeWatchCoverage(ROOT, { excludes: ["generated"] });
    const parent = `pkg/${segment}`;
    const path = `${parent}/old.js`;
    const list = listings({
      "": [directory("pkg")],
      pkg: [directory(parent)],
      [parent]: [file(path)],
    });
    await loadFilesTreeRoot(ROOT, list, FALLBACK);
    await loadFilesTreeDirectory(ROOT, "pkg", list);
    const refresh = listings({
      pkg: [directory(parent)],
      [parent]: [file(`${parent}/new.js`)],
    });
    await ensureFilesTreeAncestorsLoaded({
      fallbackError: FALLBACK,
      intent: "active-file",
      list: refresh,
      path,
      root: ROOT,
    });
    expect(snapshot().entriesByPath.has(path)).toBe(false);
    expect(snapshot().entriesByPath.has(`${parent}/new.js`)).toBe(true);
  });

  it("only reuses root files after a successful listing under a live watch", async () => {
    const path = "index.ts";
    const list = listings({ "": [file(path)] });
    await loadFilesTreeRoot(ROOT, list, FALLBACK);
    const target = {
      fallbackError: FALLBACK,
      intent: "active-file" as const,
      list,
      path,
      root: ROOT,
    };
    await ensureFilesTreeAncestorsLoaded(target);
    expect(list).toHaveBeenCalledTimes(2);
    setFilesTreeWatchCoverage(ROOT, { excludes: [] });
    await ensureFilesTreeAncestorsLoaded(target);
    await ensureFilesTreeAncestorsLoaded(target);
    expect(list).toHaveBeenCalledTimes(3);
    setFilesTreeWatchCoverage(ROOT, { excludes: [path] });
    await ensureFilesTreeAncestorsLoaded({
      ...target,
      list: listings({ "": [] }),
    });
    expect(snapshot().entriesByPath.has(path)).toBe(false);
  });

  it("does not trust a directory request started before recursive watching recovered", async () => {
    const path = "src/index.ts";
    const list = listings({
      "": [directory("src")],
      src: [file(path), file("src/new.ts")],
    });
    await loadFilesTreeRoot(ROOT, list, FALLBACK);
    const pending = Promise.withResolvers<FileEntry[]>();
    const load = loadFilesTreeDirectory(ROOT, "src", () => pending.promise);
    setFilesTreeWatchCoverage(ROOT, { excludes: [] });
    pending.resolve([file(path)]);
    await load;
    await ensureFilesTreeAncestorsLoaded({
      fallbackError: FALLBACK,
      intent: "active-file",
      list,
      path,
      root: ROOT,
    });
    expect(snapshot().entriesByPath.has("src/new.ts")).toBe(true);
  });

  it("replays watch availability to a later tree subscriber and refreshes across a polling gap", async () => {
    vi.useFakeTimers();
    const watch = vi.fn<RendererPluginContext["files"]["watch"]>(() => vi.fn());
    const hub = new FilesWatchHub({ watch });
    const editor = vi.fn();
    hub.subscribe(ROOT, editor);
    const emit = watch.mock.calls[0]?.[1];
    const status = {
      changes: [],
      coverage: { excludes: ["dist"] },
      root: ROOT,
    };
    emit?.(status);
    const parent = "dist-extra";
    const path = `${parent}/index.ts`;
    const entries = { "": [directory(parent)], [parent]: [file(path)] };
    const list = listings(entries);
    const context = {
      i18n: { t: () => FALLBACK },
    } as unknown as RendererPluginContext;
    ensureFilesTreeWatch(context, hub, ROOT, list);
    await loadFilesTreeRoot(ROOT, list, FALLBACK);
    await loadFilesTreeDirectory(ROOT, parent, list);
    const target = {
      fallbackError: FALLBACK,
      intent: "active-file" as const,
      list,
      path,
      root: ROOT,
    };
    list.mockClear();
    await ensureFilesTreeAncestorsLoaded(target);
    expect(list).not.toHaveBeenCalled();
    emit?.({ ...status, coverage: null });
    entries[parent] = [file(path), file(`${parent}/before-poll.ts`)];
    await ensureFilesTreeAncestorsLoaded(target);
    expect(snapshot().entriesByPath.has(`${parent}/before-poll.ts`)).toBe(true);
    entries[parent] = [file(path), file(`${parent}/missed.ts`)];
    emit?.(status);
    expect(editor).not.toHaveBeenCalled();
    await ensureFilesTreeAncestorsLoaded(target);
    expect(snapshot().entriesByPath.has(`${parent}/missed.ts`)).toBe(true);
    list.mockClear();
    await ensureFilesTreeAncestorsLoaded(target);
    expect(list).not.toHaveBeenCalled();
    emit?.({ changes: [{ kind: "changed", path: "." }], root: ROOT });
    await vi.advanceTimersByTimeAsync(0);
    entries[parent] = [];
    await ensureFilesTreeAncestorsLoaded(target);
    expect(snapshot().entriesByPath.has(path)).toBe(false);
    hub.dispose();
  });

  it("materializes siblings for an optimistic file under an unlisted ancestor", async () => {
    const path = "src/new.ts";
    const list = listings({
      "": [directory("src")],
      src: [file(path), file("src/sibling.ts")],
    });
    await loadFilesTreeRoot(ROOT, list, FALLBACK);
    ensureAncestorDirectoryEntries(ROOT, path);
    addFilesTreeEntry(ROOT, file(path));
    await ensureFilesTreeAncestorsLoaded({
      fallbackError: FALLBACK,
      intent: "active-file",
      list,
      path,
      root: ROOT,
    });
    expect(snapshot().entriesByPath.has("src/sibling.ts")).toBe(true);
    expect(snapshot().directoryStatesByPath.get("src")).toBe("loaded");
  });
});
