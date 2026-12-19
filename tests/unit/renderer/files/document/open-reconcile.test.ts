import type { RendererPluginContext } from "@plugins/api/renderer.ts";
import { clearDiskReplaceAuthorizationsForTests } from "@plugins/builtin/files/renderer/document/disk-protection.ts";
import { OpenDocumentReconciler } from "@plugins/builtin/files/renderer/document/open-reconcile.ts";
import {
  clearFilesDocumentStore,
  ensureDiskDocument,
  getDocument,
  markDocumentReadResult,
  moveDiskDocumentSource,
  updateDocumentContents,
} from "@plugins/builtin/files/renderer/document/store.ts";
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  clearFilesDocumentStore();
  clearDiskReplaceAuthorizationsForTests();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function seedDocument(
  contents = "# seed\n",
  mtimeMs = 1000,
  path = "notes.md"
) {
  const document = ensureDiskDocument({ path, root: "/repo" });
  markDocumentReadResult(document.id, {
    canonicalPath: path,
    contents,
    eol: "lf",
    format: { bom: false, encoding: "utf8" },
    kind: "text",
    mode: 0o644,
    mtimeMs,
    path,
    revision: `revision-${mtimeMs}`,
    root: "/repo",
    size: contents.length,
    writable: true,
  });
  return getDocument(document.id)!;
}

describe("OpenDocumentReconciler", () => {
  it("reloads when stat mtime diverges from baseMtimeMs", async () => {
    const document = seedDocument("# seed\n", 1000);
    expect(document.baseMtimeMs).toBe(1000);
    const loader = { start: vi.fn() };
    const reconciler = new OpenDocumentReconciler({
      context: {
        files: {
          stat: vi.fn(async () => ({
            exists: true,
            isDirectory: false,
            mtimeMs: 2000,
            path: "notes.md",
            root: "/repo",
            size: document.size,
          })),
        },
      } as unknown as RendererPluginContext,
      getDocumentIds: () => new Set([document.id]),
      loader,
    });

    reconciler.reconcileSoon();
    await vi.waitFor(() => expect(loader.start).toHaveBeenCalled());
    expect(loader.start).toHaveBeenCalledWith(document.id, true);
    reconciler.dispose();
  });

  it("does not reload when mtime and size are unchanged", async () => {
    const document = seedDocument("# seed\n", 1000);
    const loader = { start: vi.fn() };
    const reconciler = new OpenDocumentReconciler({
      context: {
        files: {
          stat: vi.fn(async () => ({
            exists: true,
            isDirectory: false,
            mtimeMs: 1000,
            path: "notes.md",
            root: "/repo",
            size: document.size,
          })),
        },
      } as unknown as RendererPluginContext,
      getDocumentIds: () => new Set([document.id]),
      loader,
    });

    reconciler.reconcileSoon();
    await Promise.resolve();
    await Promise.resolve();
    expect(loader.start).not.toHaveBeenCalled();
    reconciler.dispose();
  });

  it("schedules reload when the backing file is absent", async () => {
    const document = seedDocument();
    const loader = { start: vi.fn() };
    const reconciler = new OpenDocumentReconciler({
      context: {
        files: {
          stat: vi.fn(async () => ({
            exists: false,
            isDirectory: false,
            mtimeMs: null,
            path: "notes.md",
            root: "/repo",
            size: null,
          })),
        },
      } as unknown as RendererPluginContext,
      getDocumentIds: () => new Set([document.id]),
      loader,
    });

    reconciler.reconcileSoon();
    await vi.waitFor(() =>
      expect(loader.start).toHaveBeenCalledWith(document.id, true)
    );
    reconciler.dispose();
  });

  it("still reloads dirty documents so loader can mark conflict", async () => {
    const document = seedDocument("# saved\n", 1000);
    updateDocumentContents(document.id, "# local\n");
    const loader = { start: vi.fn() };
    const reconciler = new OpenDocumentReconciler({
      context: {
        files: {
          stat: vi.fn(async () => ({
            exists: true,
            isDirectory: false,
            mtimeMs: 5000,
            path: "notes.md",
            root: "/repo",
            size: 20,
          })),
        },
      } as unknown as RendererPluginContext,
      getDocumentIds: () => new Set([document.id]),
      loader,
    });

    reconciler.reconcileSoon();
    await vi.waitFor(() =>
      expect(loader.start).toHaveBeenCalledWith(document.id, true)
    );
    reconciler.dispose();
  });

  it("does not periodic-reload when fingerprint is still unknown", async () => {
    const document = ensureDiskDocument({
      path: "notes.md",
      root: "/repo",
    });
    // Idle shell: no successful text load → baseMtimeMs/size null.
    expect(getDocument(document.id)?.baseMtimeMs).toBeNull();
    const loader = { start: vi.fn() };
    const reconciler = new OpenDocumentReconciler({
      context: {
        files: {
          stat: vi.fn(async () => ({
            exists: true,
            isDirectory: false,
            mtimeMs: 9999,
            path: "notes.md",
            root: "/repo",
            size: 42,
          })),
        },
      } as unknown as RendererPluginContext,
      getDocumentIds: () => new Set([document.id]),
      loader,
    });

    reconciler.reconcileSoon();
    await Promise.resolve();
    await Promise.resolve();
    expect(loader.start).not.toHaveBeenCalled();
    reconciler.dispose();
  });

  function startBlockedPass() {
    vi.useFakeTimers();
    const a = seedDocument("a", 1000, "a.md");
    const b = seedDocument("b", 1000, "b.md");
    const c = seedDocument("c", 1000, "c.md");
    const other = seedDocument("other", 1000, "other.md");
    const acquired = new Set([a.id, b.id, c.id, other.id]);
    const loader = { start: vi.fn() };
    const { promise: gate, resolve: unblock } = Promise.withResolvers<void>();
    const stat = vi.fn(
      async ({ path, root }: { path: string; root: string }) => {
        if (path === "a.md") {
          await gate;
        }
        return {
          exists: true,
          isDirectory: false,
          mtimeMs: 2000,
          path,
          root,
          size: 1,
        };
      }
    );
    const reconciler = new OpenDocumentReconciler({
      context: { files: { stat } } as unknown as RendererPluginContext,
      getDocumentIds: () => acquired,
      loader,
    });
    reconciler.reconcileSoon(a.id);
    return { a, acquired, b, c, loader, reconciler, stat, unblock };
  }

  it("merges queued tab checks without checking unrelated or released tabs", async () => {
    const { a, acquired, b, c, loader, reconciler, stat, unblock } =
      startBlockedPass();
    reconciler.reconcileSoon(a.id);
    reconciler.reconcileSoon(b.id);
    reconciler.reconcileSoon(c.id);
    reconciler.reconcileSoon(b.id);
    acquired.delete(c.id);
    unblock();
    await vi.advanceTimersByTimeAsync(0);
    expect(stat.mock.calls.map(([source]) => source.path)).toEqual([
      "a.md",
      "a.md",
      "b.md",
    ]);
    expect(loader.start).toHaveBeenCalledWith(b.id, true);
    reconciler.dispose();
  });

  it("lets a full request supersede queued ids in either order", async () => {
    const { b, c, reconciler, stat, unblock } = startBlockedPass();
    reconciler.reconcileSoon(b.id);
    reconciler.reconcileSoon();
    reconciler.reconcileSoon(c.id);
    unblock();
    await vi.advanceTimersByTimeAsync(0);
    expect(stat.mock.calls.map(([source]) => source.path).sort()).toEqual([
      "a.md",
      "a.md",
      "b.md",
      "c.md",
      "other.md",
    ]);
    reconciler.dispose();
  });

  it("drops stale completions and queued work across stop and restart", async () => {
    const { b, c, loader, reconciler, stat, unblock } = startBlockedPass();
    try {
      reconciler.reconcileSoon(b.id);
      reconciler.stop();
      reconciler.reconcileSoon();
      reconciler.start();
      reconciler.reconcileSoon(c.id);
      unblock();
      await vi.advanceTimersByTimeAsync(0);
      expect(stat.mock.calls.map(([source]) => source.path)).toEqual([
        "a.md",
        "c.md",
      ]);
      expect(loader.start.mock.calls).toEqual([[c.id, true]]);
    } finally {
      reconciler.dispose();
    }
  });

  it("discards the pending full pass and never resumes after disposal", async () => {
    const { loader, reconciler, stat, unblock } = startBlockedPass();
    reconciler.reconcileSoon();
    reconciler.dispose();
    reconciler.start();
    reconciler.reconcileSoon();
    unblock();
    await vi.advanceTimersByTimeAsync(0);
    expect(stat).toHaveBeenCalledOnce();
    expect(loader.start).not.toHaveBeenCalled();
  });

  it("does not apply a stat to a moved path or follow an old queued alias", async () => {
    const { b, loader, reconciler, stat, unblock } = startBlockedPass();
    reconciler.reconcileSoon(b.id);
    await moveDiskDocumentSource("/repo", "a.md", "moved-a.md");
    await moveDiskDocumentSource("/repo", "b.md", "moved-b.md");
    unblock();
    await vi.advanceTimersByTimeAsync(0);
    expect(stat).toHaveBeenCalledOnce();
    expect(loader.start).not.toHaveBeenCalled();
    reconciler.dispose();
  });
});
