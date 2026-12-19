import { EventEmitter } from "node:events";
import { existsSync, type FSWatcher } from "node:fs";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  createFileWatchService,
  FILE_WATCH_PROBE_CONCURRENCY,
  type FsWatchFn,
} from "@main/services/files/watch-service.ts";
import type { FileWatchEvent } from "@shared/contracts/file/watch.ts";
import { afterEach, describe, expect, it, vi } from "vitest";

class FakeWatcher extends EventEmitter {
  close = vi.fn();
}

const pathExists = async (absolutePath: string): Promise<boolean> =>
  existsSync(absolutePath);

function changesOnly(listener: (event: FileWatchEvent) => void) {
  return (event: FileWatchEvent) => {
    if (event.changes.length > 0) {
      listener(event);
    }
  };
}

describe("createFileWatchService", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("debounces and emits relative path changes for a root", async () => {
    vi.useFakeTimers();
    const watchers: FakeWatcher[] = [];
    const fsWatch: FsWatchFn = (_target, _options, listener) => {
      const watcher = new FakeWatcher();
      watchers.push(watcher);
      watcher.on("change", (eventType: string, filename: string) => {
        listener(eventType, filename);
      });
      return watcher as unknown as ReturnType<FsWatchFn>;
    };
    const root = await mkdtemp(join(tmpdir(), "pier-file-watch-"));
    await mkdir(join(root, "src"));
    await writeFile(join(root, "src", "a.ts"), "export {};\n");
    const service = createFileWatchService({
      pathExists,
      debounceMs: 50,
      fsWatch,
      maxWaitMs: 200,
      pollMs: 60_000,
    });
    const events: Array<{ path: string; kind: string }> = [];
    const stop = service.watch(root, (event) => {
      for (const change of event.changes) {
        events.push({ kind: change.kind, path: change.path });
      }
    });

    expect(watchers).toHaveLength(1);
    watchers[0]?.emit("change", "rename", "src/b.ts");
    await writeFile(join(root, "src", "b.ts"), "export {};\n");
    watchers[0]?.emit("change", "rename", "src/b.ts");

    await vi.advanceTimersByTimeAsync(60);
    expect(events.some((event) => event.path === "src/b.ts")).toBe(true);

    stop();
    service.dispose();
  });

  it("does not emit poll sentinels while the fs watcher is healthy", async () => {
    vi.useFakeTimers();
    const fsWatch: FsWatchFn = () =>
      new FakeWatcher() as unknown as ReturnType<FsWatchFn>;
    const root = await mkdtemp(join(tmpdir(), "pier-file-watch-healthy-"));
    const service = createFileWatchService({
      pathExists,
      debounceMs: 10,
      fsWatch,
      maxWaitMs: 50,
      pollMs: 100,
    });
    const listener = vi.fn();
    const stop = service.watch(root, changesOnly(listener));

    await vi.advanceTimersByTimeAsync(500);

    expect(listener).not.toHaveBeenCalled();
    stop();
    service.dispose();
  });

  it("reports effective exclusions and loss of coverage without fabricating a file change", async () => {
    vi.useFakeTimers();
    const root = "/repo";
    const watcher = new FakeWatcher();
    const service = createFileWatchService({
      debounceMs: 10,
      fsWatch: (_root, _options, listener) => {
        watcher.on("change", listener);
        return watcher as unknown as FSWatcher;
      },
      pathExists: async () => true,
      pollMs: 100,
      retryMs: 50,
    });
    const statuses: FileWatchEvent["coverage"][] = [];
    const changes: string[] = [];
    const stop = service.watch(root, (event) => {
      if (event.coverage !== undefined) statuses.push(event.coverage);
      for (const change of event.changes) changes.push(change.path);
    });
    expect(statuses).toEqual([{ excludes: [] }]);
    const stopExtra = service.watch(`${root}/`, vi.fn(), {
      excludes: ["generated", "foo/bar", ""],
    });
    expect(statuses.at(-1)).toEqual({ excludes: ["generated"] });
    for (const segment of [
      "dist",
      "coverage",
      ".next",
      "generated",
      "dist-extra",
    ]) {
      watcher.emit("change", "rename", `pkg/${segment}/a.js`);
    }
    await vi.advanceTimersByTimeAsync(10);
    expect(changes).toEqual(["pkg/dist-extra/a.js"]);
    stopExtra();
    expect(statuses.at(-1)).toEqual({ excludes: [] });
    watcher.emit("error", new Error("unavailable"));
    expect(statuses.at(-1)).toBeNull();
    await vi.advanceTimersByTimeAsync(50);
    expect(statuses.at(-1)).toEqual({ excludes: [] });
    expect(changes).toEqual(["pkg/dist-extra/a.js"]);
    stop();
    service.dispose();
  });

  it("restores coverage after a queued polling sentinel is delivered late", async () => {
    vi.useFakeTimers();
    const watcher = new FakeWatcher();
    const service = createFileWatchService({
      debounceMs: 20,
      fsWatch: () => watcher as unknown as FSWatcher,
      pollMs: 30,
      retryMs: 40,
    });
    const events: FileWatchEvent[] = [];
    const stop = service.watch("/repo", (event) => events.push(event));
    watcher.emit("error", new Error("watch lost"));
    await vi.advanceTimersByTimeAsync(50);
    const sentinel = events.findIndex((event) =>
      event.changes.some(({ path }) => path === ".")
    );
    expect(sentinel).toBeGreaterThan(0);
    expect(
      events
        .slice(sentinel + 1)
        .some((event) => event.coverage?.excludes.length === 0)
    ).toBe(true);
    stop();
    service.dispose();
  });

  it("falls back to poll sentinels when the fs watcher cannot start", async () => {
    vi.useFakeTimers();
    const fsWatch: FsWatchFn = () => {
      throw new Error("watch unavailable");
    };
    const root = await mkdtemp(join(tmpdir(), "pier-file-watch-fallback-"));
    const service = createFileWatchService({
      pathExists,
      debounceMs: 10,
      fsWatch,
      maxWaitMs: 50,
      pollMs: 100,
    });
    const listener = vi.fn();
    const stop = service.watch(root, changesOnly(listener));

    await vi.advanceTimersByTimeAsync(150);

    expect(listener).toHaveBeenCalled();
    const event = listener.mock.calls.at(0)?.at(0) as {
      changes: Array<{ kind: string; path: string }>;
    };
    expect(event.changes).toEqual([{ kind: "changed", path: "." }]);
    stop();
    service.dispose();
  });

  it("backs off poll sentinels while the fs watcher stays unavailable", async () => {
    vi.useFakeTimers();
    const fsWatch: FsWatchFn = () => {
      throw new Error("watch unavailable");
    };
    const root = await mkdtemp(join(tmpdir(), "pier-file-watch-backoff-"));
    const service = createFileWatchService({
      pathExists,
      debounceMs: 10,
      fsWatch,
      maxWaitMs: 50,
      pollMs: 100,
      retryMs: 600_000,
    });
    const listener = vi.fn();
    const stop = service.watch(root, changesOnly(listener));

    // 首档 100ms，之后每档翻倍：100 → 300 → 700 → 1500。
    await vi.advanceTimersByTimeAsync(110);
    expect(listener).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(190);
    expect(listener).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(10);
    expect(listener).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(399);
    expect(listener).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(listener).toHaveBeenCalledTimes(3);
    // 700 → 1500 之间不应有第四次。
    await vi.advanceTimersByTimeAsync(790);
    expect(listener).toHaveBeenCalledTimes(3);

    stop();
    service.dispose();
  });

  it("stops poll sentinels once the fs watcher recovers", async () => {
    vi.useFakeTimers();
    const watchers: FakeWatcher[] = [];
    let unavailable = true;
    const fsWatch: FsWatchFn = (_target, _options, listener) => {
      if (unavailable) {
        throw new Error("watch unavailable");
      }
      const watcher = new FakeWatcher();
      watchers.push(watcher);
      watcher.on("change", (eventType: string, filename: string) => {
        listener(eventType, filename);
      });
      return watcher as unknown as ReturnType<FsWatchFn>;
    };
    const root = await mkdtemp(join(tmpdir(), "pier-file-watch-recover-"));
    const service = createFileWatchService({
      pathExists,
      debounceMs: 10,
      fsWatch,
      maxWaitMs: 50,
      pollMs: 100,
      retryMs: 1000,
    });
    const listener = vi.fn();
    const stop = service.watch(root, changesOnly(listener));

    await vi.advanceTimersByTimeAsync(110);
    expect(listener).toHaveBeenCalledTimes(1);

    // 1000ms 时重试建立 watcher 成功；此前 300 / 700 两次哨兵照常发出。
    unavailable = false;
    await vi.advanceTimersByTimeAsync(900);
    expect(listener).toHaveBeenCalledTimes(3);
    expect(watchers).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(10_000);
    expect(listener).toHaveBeenCalledTimes(3);

    // 真实 watcher 恢复后事件仍走原路径。
    await writeFile(join(root, "real.ts"), "export {};\n");
    watchers[0]?.emit("change", "change", "real.ts");
    await vi.advanceTimersByTimeAsync(20);
    expect(listener).toHaveBeenCalledTimes(4);
    const lastEvent = listener.mock.calls.at(-1)?.at(0) as {
      changes: Array<{ kind: string; path: string }>;
    };
    expect(lastEvent.changes).toEqual([{ kind: "changed", path: "real.ts" }]);

    stop();
    service.dispose();
  });

  it("emits events with the client-subscribed root string, not only resolve()", async () => {
    vi.useFakeTimers();
    const watchers: FakeWatcher[] = [];
    const fsWatch: FsWatchFn = (_target, _options, listener) => {
      const watcher = new FakeWatcher();
      watchers.push(watcher);
      watcher.on("change", (eventType: string, filename: string) => {
        listener(eventType, filename);
      });
      return watcher as unknown as ReturnType<FsWatchFn>;
    };
    const root = await mkdtemp(join(tmpdir(), "pier-file-watch-client-root-"));
    const clientRoot = `${root}/`;
    const service = createFileWatchService({
      pathExists,
      debounceMs: 10,
      fsWatch,
      maxWaitMs: 50,
      pollMs: 60_000,
    });
    const listener = vi.fn();
    const stop = service.watch(clientRoot, listener);

    await writeFile(join(root, "notes.md"), "# hi\n");
    watchers[0]?.emit("change", "change", "notes.md");
    await vi.advanceTimersByTimeAsync(30);

    expect(listener).toHaveBeenCalledWith(
      expect.objectContaining({
        changes: [{ kind: "changed", path: "notes.md" }],
        root: clientRoot,
      })
    );
    stop();
    service.dispose();
  });

  it("filters noise segments such as node_modules", async () => {
    vi.useFakeTimers();
    const watchers: FakeWatcher[] = [];
    const fsWatch: FsWatchFn = (_target, _options, listener) => {
      const watcher = new FakeWatcher();
      watchers.push(watcher);
      watcher.on("change", (eventType: string, filename: string) => {
        listener(eventType, filename);
      });
      return watcher as unknown as ReturnType<FsWatchFn>;
    };
    const root = await mkdtemp(join(tmpdir(), "pier-file-watch-noise-"));
    const service = createFileWatchService({
      pathExists,
      debounceMs: 10,
      fsWatch,
      maxWaitMs: 50,
      pollMs: 60_000,
    });
    const listener = vi.fn();
    const stop = service.watch(root, changesOnly(listener));
    watchers[0]?.emit("change", "change", "node_modules/pkg/index.js");
    await vi.advanceTimersByTimeAsync(30);
    expect(listener).not.toHaveBeenCalled();
    stop();
    service.dispose();
  });

  it("classifies rename of a missing path as deleted without sync fs in the watch callback", async () => {
    vi.useFakeTimers();
    const watchers: FakeWatcher[] = [];
    const fsWatch: FsWatchFn = (_target, _options, listener) => {
      const watcher = new FakeWatcher();
      watchers.push(watcher);
      watcher.on("change", (eventType: string, filename: string) => {
        listener(eventType, filename);
      });
      return watcher as unknown as ReturnType<FsWatchFn>;
    };
    const root = await mkdtemp(join(tmpdir(), "pier-file-watch-deleted-"));
    const service = createFileWatchService({
      pathExists,
      debounceMs: 10,
      fsWatch,
      maxWaitMs: 50,
      pollMs: 60_000,
    });
    const events: Array<{ path: string; kind: string }> = [];
    const stop = service.watch(root, (event) => {
      for (const change of event.changes) {
        events.push({ kind: change.kind, path: change.path });
      }
    });
    watchers[0]?.emit("change", "rename", "gone.ts");
    await vi.advanceTimersByTimeAsync(20);
    expect(events).toEqual([{ kind: "deleted", path: "gone.ts" }]);
    stop();
    service.dispose();
  });

  it("bounds concurrent existence probes within one flush and keeps event order", async () => {
    vi.useFakeTimers();
    const watchers: FakeWatcher[] = [];
    const fsWatch: FsWatchFn = (_target, _options, listener) => {
      const watcher = new FakeWatcher();
      watchers.push(watcher);
      watcher.on("change", (eventType: string, filename: string) => {
        listener(eventType, filename);
      });
      return watcher as unknown as ReturnType<FsWatchFn>;
    };
    let inFlight = 0;
    let peakInFlight = 0;
    const release: Array<() => void> = [];
    const gatedPathExists = (): Promise<boolean> => {
      inFlight += 1;
      peakInFlight = Math.max(peakInFlight, inFlight);
      return new Promise<boolean>((resolve) => {
        release.push(() => {
          inFlight -= 1;
          resolve(true);
        });
      });
    };
    const root = await mkdtemp(join(tmpdir(), "pier-file-watch-bounded-"));
    const service = createFileWatchService({
      pathExists: gatedPathExists,
      debounceMs: 10,
      fsWatch,
      maxWaitMs: 50,
      pollMs: 60_000,
    });
    const events: string[][] = [];
    const stop = service.watch(
      root,
      changesOnly((event) => {
        events.push(event.changes.map((change) => change.path));
      })
    );
    const total = FILE_WATCH_PROBE_CONCURRENCY * 3;
    const paths = Array.from({ length: total }, (_, index) => `f-${index}.ts`);
    for (const path of paths) {
      watchers[0]?.emit("change", "rename", path);
    }
    await vi.advanceTimersByTimeAsync(20);
    expect(peakInFlight).toBe(FILE_WATCH_PROBE_CONCURRENCY);

    while (release.length > 0) {
      release.shift()?.();
      await vi.advanceTimersByTimeAsync(0);
    }
    expect(peakInFlight).toBe(FILE_WATCH_PROBE_CONCURRENCY);
    expect(events).toEqual([paths]);
    stop();
    service.dispose();
  });

  it("does not let an in-flight flush restart the maxWait clock for later events", async () => {
    vi.useFakeTimers();
    const watchers: FakeWatcher[] = [];
    const fsWatch: FsWatchFn = (_target, _options, listener) => {
      const watcher = new FakeWatcher();
      watchers.push(watcher);
      watcher.on("change", (eventType: string, filename: string) => {
        listener(eventType, filename);
      });
      return watcher as unknown as ReturnType<FsWatchFn>;
    };
    const gate: { release: (() => void) | null } = { release: null };
    const slowPathExists = (absolutePath: string): Promise<boolean> => {
      if (absolutePath.endsWith("slow.ts") && gate.release === null) {
        return new Promise<boolean>((resolve) => {
          gate.release = () => resolve(true);
        });
      }
      return Promise.resolve(true);
    };
    const root = await mkdtemp(join(tmpdir(), "pier-file-watch-maxwait-"));
    const service = createFileWatchService({
      pathExists: slowPathExists,
      debounceMs: 50,
      fsWatch,
      maxWaitMs: 200,
      pollMs: 60_000,
    });
    const batches: Array<{ at: number; paths: string[] }> = [];
    const start = Date.now();
    const stop = service.watch(
      root,
      changesOnly((event) => {
        batches.push({
          at: Date.now() - start,
          paths: event.changes.map((change) => change.path),
        });
      })
    );

    watchers[0]?.emit("change", "change", "slow.ts");
    await vi.advanceTimersByTimeAsync(50);
    expect(batches).toEqual([]);
    // First flush is now blocked on the slow probe; keep writing every 40ms so
    // the debounce timer keeps expiring while that flush is still in flight.
    for (let tick = 0; tick < 10; tick += 1) {
      watchers[0]?.emit("change", "change", `later-${tick}.ts`);
      await vi.advanceTimersByTimeAsync(40);
    }
    gate.release?.();
    await vi.advanceTimersByTimeAsync(0);
    expect(batches).toHaveLength(2);
    expect(batches[0]?.paths).toEqual(["slow.ts"]);
    // Later events waited well past maxWait already → flushed immediately,
    // not re-debounced from scratch.
    expect(batches[1]?.paths).toHaveLength(10);
    expect(batches[1]?.at).toBeLessThanOrEqual((batches[0]?.at ?? 0) + 1);
    stop();
    service.dispose();
  });
});
