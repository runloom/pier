// @vitest-environment node
import { EventEmitter } from "node:events";
import { installRendererFailureRecovery } from "@main/windows/renderer-failure-recovery.ts";
import type { RendererHangSampleResult } from "@main/windows/renderer-hang-capture.ts";
import { PIER } from "@shared/ipc-channels.ts";
import {
  type LogRecord,
  resetDefaultLogSinkForTests,
  setDefaultLogSink,
} from "@shared/logger.ts";
import { dialog, powerMonitor } from "electron";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("electron", async () => {
  // Vitest hoists this mock before the fixture's static imports initialize.
  const { EventEmitter } = await import("node:events");
  return {
    app: {
      getAppMetrics: () => [{ type: "Tab", pid: 4242 }],
      getLocale: () => "zh-CN",
      getPath: () => "/tmp/pier-user-data",
    },
    dialog: { showMessageBox: vi.fn() },
    powerMonitor: new EventEmitter(),
  };
});
vi.mock("@main/state/preferences.ts", () => ({
  readPreferences: async () => ({ language: "en" }),
}));

const records: LogRecord[] = [];
const wait = { response: 0, checkboxChecked: false };
const reload = { response: 1, checkboxChecked: false };
const show = vi.mocked(dialog.showMessageBox);
const onCleanup: (() => void)[] = [];

function setup() {
  const host = Object.assign(new EventEmitter(), {
    isVisible: vi.fn(() => true),
    setOpacity: vi.fn(),
    show: vi.fn(),
  });
  const wc = Object.assign(new EventEmitter(), {
    forcefullyCrashRenderer: vi.fn(),
    getOSProcessId: vi.fn(() => 4242),
    getProcessId: () => 7,
    getURL: vi.fn(() => "http://localhost:5173/app?token=secret#x"),
    ipc: new EventEmitter(),
    isDestroyed: vi.fn(() => false),
    loadURL: vi.fn(async (_url: string) => undefined),
    mainFrame: {},
    send: vi.fn<(_channel: string, _id: number) => void>(),
  });
  const window = {
    close: vi.fn(),
    destroy: vi.fn(),
    focus: vi.fn(),
    host,
    id: 99,
    isDestroyed: vi.fn(() => false),
    isFocused: vi.fn(() => true),
    isMinimized: vi.fn(() => false),
    webContents: wc,
  };
  const deps = {
    beforeLoadFailure: vi.fn(),
    beforeRendererGone: vi.fn(),
    captureHangSample: vi.fn(
      async (): Promise<RendererHangSampleResult> => ({
        file: null,
        ok: false,
        reason: "platform",
      })
    ),
    captureHangStack: vi.fn(async () => ({
      frames: [
        {
          column: 12,
          functionName: "walkBlockTree",
          line: 88,
          url: "assets/markdown.js",
        },
      ],
      ok: true,
    })),
    isContentVisible: vi.fn(() => true),
    isQuitting: vi.fn(() => false),
    rearmBoot: vi.fn(),
    reloadAppEntry: vi.fn(),
    window: window as never,
  };
  installRendererFailureRecovery(deps);
  wc.emit("did-navigate", {}, wc.getURL());
  onCleanup.push(() => wc.emit("destroyed"));
  return {
    ...deps,
    window,
    wc,
    host,
    pong: (id = wc.send.mock.calls.at(-1)?.[1], senderFrame = wc.mainFrame) =>
      wc.ipc.emit(PIER.RENDERER_PONG, { senderFrame }, id),
    gone: (reason = "crashed") =>
      wc.emit("render-process-gone", {}, { exitCode: 5, reason }),
  };
}

function record(msg: string) {
  return records.find((r) => r.scope === "renderer.failure" && r.msg === msg);
}

beforeEach(() => {
  vi.useFakeTimers();
  records.length = 0;
  show.mockReset().mockResolvedValue(wait);
  setDefaultLogSink((entry) => records.push(entry));
});

afterEach(() => {
  for (const dispose of onCleanup.splice(0)) dispose();
  resetDefaultLogSinkForTests();
  vi.useRealTimers();
});

describe("renderer recovery", () => {
  it("links a real crash to a single recovery page and stops probing the data URL", async () => {
    const { wc, gone } = setup();
    gone();
    await vi.advanceTimersByTimeAsync(0);
    const crash = record("render-process-gone");
    expect(crash?.level).toBe("error");
    expect(crash?.ctx).toMatchObject({
      exitCode: 5,
      forceCrashed: false,
      mainPid: expect.any(Number),
      reason: "crashed",
      rendererOsPid: 4242,
      url: "http://localhost:5173/app",
      windowId: 99,
    });
    const id = String(crash?.ctx?.incidentId);
    expect(id).toMatch(/^[0-9a-f]{12}$/u);
    const url = wc.loadURL.mock.calls[0]?.[0] ?? "";
    expect(decodeURIComponent(url)).toContain("crashed (exit 5)");
    expect(decodeURIComponent(url)).toContain(`incident: ${id}`);
    expect(decodeURIComponent(url)).toContain("logs:");
    expect(record("recovery-page-loaded")?.ctx?.incidentId).toBe(id);
    wc.getURL.mockReturnValue(url);
    wc.emit("did-navigate", {}, wc.getURL());
    await vi.advanceTimersByTimeAsync(30_000);
    expect(wc.send).not.toHaveBeenCalled();
  });

  it("does not report a clean exit as a crash", () => {
    const { gone, beforeRendererGone, wc } = setup();
    gone("clean-exit");
    expect(beforeRendererGone).toHaveBeenCalledOnce();
    expect(record("render-process-clean-exit")?.level).toBe("info");
    expect(wc.loadURL).not.toHaveBeenCalled();
  });

  it("recovers from a short stall on the second probe without sampling", async () => {
    const { wc, pong, captureHangSample } = setup();
    await vi.advanceTimersByTimeAsync(9100);
    expect(wc.send).toHaveBeenCalledTimes(2);
    pong();
    await vi.advanceTimersByTimeAsync(4900);
    expect(captureHangSample).not.toHaveBeenCalled();
    expect(show).not.toHaveBeenCalled();
  });

  it("captures once without Electron unresponsive and ignores false recovery, stale and subframe replies", async () => {
    const { wc, host, pong, captureHangSample, captureHangStack } = setup();
    await vi.advanceTimersByTimeAsync(9100);
    wc.emit("responsive");
    pong(1);
    pong(2, {});
    wc.emit("unresponsive");
    await vi.advanceTimersByTimeAsync(4000);
    expect(captureHangSample).toHaveBeenCalledOnce();
    expect(captureHangStack).toHaveBeenCalledOnce();
    expect(record("renderer-hang-stack")?.ctx).toMatchObject({
      frames: [{ functionName: "walkBlockTree", line: 88, column: 12 }],
    });
    expect(show).toHaveBeenCalledWith(
      host,
      expect.objectContaining({
        buttons: ["Keep waiting", "Reload interface"],
        cancelId: 0,
        defaultId: 0,
      })
    );
    await vi.advanceTimersByTimeAsync(30_000);
    expect(wc.send).toHaveBeenCalledTimes(2);
    expect(wc.forcefullyCrashRenderer).not.toHaveBeenCalled();
    pong();
    expect(record("renderer-responsive")).toBeDefined();
  });

  it("only reloads on explicit approval and a missed final probe, without a second prompt", async () => {
    show.mockResolvedValue(reload);
    const { wc, gone, reloadAppEntry } = setup();
    wc.forcefullyCrashRenderer.mockImplementation(() => gone("killed"));
    await vi.advanceTimersByTimeAsync(13_100);
    expect(wc.send).toHaveBeenCalledTimes(3);
    expect(wc.forcefullyCrashRenderer).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2000);
    expect(wc.forcefullyCrashRenderer).toHaveBeenCalledOnce();
    expect(reloadAppEntry).toHaveBeenCalledOnce();
    expect(wc.loadURL).not.toHaveBeenCalled();
    expect(show).toHaveBeenCalledOnce();
    const incidentId = record("renderer-unresponsive")?.ctx?.incidentId;
    expect(record("render-process-gone")?.ctx).toMatchObject({
      forceCrashed: true,
      hadUnresponsive: true,
      incidentId,
    });
    for (const key of [
      "renderer-hang-sample",
      "renderer-hang-stack",
      "renderer-force-crash",
    ]) {
      expect(record(key)?.ctx?.incidentId).toBe(incidentId);
    }
    expect(
      records.findIndex((r) => r.msg === "renderer-hang-stack")
    ).toBeLessThan(records.findIndex((r) => r.msg === "renderer-force-crash"));
  });

  it.each([
    "pong",
    "navigate",
    "gone",
    "quit",
    "pid",
    "blur",
    "hide",
    "minimize",
    "suspend",
    "lock-screen",
  ])("cancels approved reload on %s during final confirmation", async (action) => {
    show.mockResolvedValue(reload);
    const { wc, host, pong, gone, isQuitting } = setup();
    await vi.advanceTimersByTimeAsync(13_010);
    expect(show).toHaveBeenCalledOnce();
    if (action === "pong") pong();
    else if (action === "navigate")
      wc.emit("did-start-navigation", {
        isMainFrame: true,
        isSameDocument: false,
        url: "file:///app.html",
      });
    else if (action === "gone") gone();
    else if (action === "quit") isQuitting.mockReturnValue(true);
    else if (action === "pid") wc.getOSProcessId.mockReturnValue(888);
    else if (action === "suspend" || action === "lock-screen")
      powerMonitor.emit(action);
    else host.emit(action);
    await vi.advanceTimersByTimeAsync(2500);
    expect(wc.forcefullyCrashRenderer).not.toHaveBeenCalled();
  });

  it("cancels an open sheet on a real reply even if the old dialog later returns reload", async () => {
    const decision = Promise.withResolvers<typeof reload>();
    show.mockReturnValueOnce(decision.promise);
    const { pong, wc } = setup();
    await vi.advanceTimersByTimeAsync(13_010);
    const signal = show.mock.calls[0]?.at(-1)?.signal;
    expect(signal?.aborted).toBe(false);
    pong();
    expect(signal?.aborted).toBe(true);
    decision.resolve(reload);
    await vi.advanceTimersByTimeAsync(3000);
    expect(wc.forcefullyCrashRenderer).not.toHaveBeenCalled();
  });

  it("discards a recovered sample and handles a later hang independently", async () => {
    const { wc, pong, captureHangSample, captureHangStack } = setup();
    const sample = Promise.withResolvers<RendererHangSampleResult>();
    captureHangSample.mockReturnValueOnce(sample.promise);
    wc.emit("unresponsive");
    wc.emit("unresponsive");
    await vi.advanceTimersByTimeAsync(8050);
    expect(captureHangSample).toHaveBeenCalledOnce();
    pong();
    sample.resolve({ file: null, ok: false, reason: "platform" });
    await vi.advanceTimersByTimeAsync(10);
    expect(captureHangStack).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(13_010);
    expect(captureHangSample).toHaveBeenCalledTimes(2);
    expect(show).toHaveBeenCalledOnce();
  });

  it("keeps the terminal window intact when collection or the dialog fails", async () => {
    const { captureHangSample, window, wc } = setup();
    captureHangSample.mockRejectedValueOnce(new Error("sample unavailable"));
    show.mockRejectedValueOnce(new Error("dialog unavailable"));
    await vi.advanceTimersByTimeAsync(26_010);
    expect(show).toHaveBeenCalledOnce();
    expect(wc.forcefullyCrashRenderer).not.toHaveBeenCalled();
    expect(window.destroy).not.toHaveBeenCalled();
    expect(record("unresponsive-handler-failed")).toBeDefined();
  });

  it.each([
    "throw",
    "missing exit",
  ])("allows retry after %s only after another unanswered probe", async (mode) => {
    const { wc, gone, reloadAppEntry, captureHangSample, rearmBoot } = setup();
    show.mockResolvedValue(reload);
    if (mode === "throw")
      wc.forcefullyCrashRenderer.mockImplementationOnce(() => {
        throw new Error("refused");
      });
    else wc.forcefullyCrashRenderer.mockImplementationOnce(() => undefined);
    wc.forcefullyCrashRenderer.mockImplementationOnce(() => gone("killed"));
    await vi.advanceTimersByTimeAsync(mode === "throw" ? 15_010 : 25_010);
    expect(show).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({
        buttons: ["Keep waiting", "Retry"],
        defaultId: 0,
        cancelId: 0,
        type: "error",
      })
    );
    expect(wc.forcefullyCrashRenderer).toHaveBeenCalledOnce();
    expect(reloadAppEntry).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2000);
    expect(rearmBoot).toHaveBeenCalledOnce();
    expect(reloadAppEntry).toHaveBeenCalledOnce();
    expect(captureHangSample).toHaveBeenCalledOnce();
  });

  it("withdraws the retry dialog if the old page starts responding", async () => {
    const { wc, pong, reloadAppEntry } = setup();
    const decision = Promise.withResolvers<typeof reload>();
    show.mockResolvedValueOnce(reload).mockReturnValueOnce(decision.promise);
    wc.forcefullyCrashRenderer.mockImplementationOnce(() => {
      throw new Error("refused");
    });
    await vi.advanceTimersByTimeAsync(15_050);
    const signal = show.mock.calls[1]?.at(-1)?.signal;
    expect(signal?.aborted).toBe(false);
    pong();
    expect(signal?.aborted).toBe(true);
    decision.resolve(reload);
    await vi.advanceTimersByTimeAsync(3000);
    expect(wc.forcefullyCrashRenderer).toHaveBeenCalledOnce();
    expect(reloadAppEntry).not.toHaveBeenCalled();
  });

  it("monitors a replacement document before load finishes and ignores the old pong", async () => {
    const { wc, pong, rearmBoot, captureHangSample } = setup();
    await vi.advanceTimersByTimeAsync(5100);
    wc.emit("did-start-navigation", {
      isMainFrame: true,
      isSameDocument: false,
      url: wc.getURL(),
    });
    expect(rearmBoot).toHaveBeenCalledOnce();
    wc.emit("did-navigate", {}, wc.getURL());
    await vi.advanceTimersByTimeAsync(9200);
    pong(1);
    await vi.advanceTimersByTimeAsync(4000);
    expect(captureHangSample).toHaveBeenCalledOnce();
    expect(show).toHaveBeenCalledOnce();
  });

  it("does not attribute a later crash to a failed recovery", async () => {
    const { wc, gone } = setup();
    show.mockResolvedValue(reload);
    wc.forcefullyCrashRenderer.mockImplementationOnce(() => {
      throw new Error("gone");
    });
    await vi.advanceTimersByTimeAsync(15_010);
    expect(record("force-crash-failed")).toBeDefined();
    gone();
    const crash = record("render-process-gone");
    expect(crash?.ctx).toMatchObject({
      forceCrashed: false,
      hadUnresponsive: true,
    });
    expect(crash?.ctx?.incidentId).not.toBe(
      record("renderer-unresponsive")?.ctx?.incidentId
    );
    expect(wc.loadURL).toHaveBeenCalledOnce();
  });

  it("waits for a fresh foreground interval after system sleep, screen lock, and app blur", async () => {
    const { wc, host, captureHangSample } = setup();
    await vi.advanceTimersByTimeAsync(9100);
    powerMonitor.emit("lock-screen");
    powerMonitor.emit("suspend");
    powerMonitor.emit("resume");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(wc.send).toHaveBeenCalledTimes(2);
    powerMonitor.emit("unlock-screen");
    await vi.advanceTimersByTimeAsync(9100);
    host.emit("blur");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(wc.send).toHaveBeenCalledTimes(4);
    host.emit("focus");
    await vi.advanceTimersByTimeAsync(12_990);
    expect(captureHangSample).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(20);
    expect(captureHangSample).toHaveBeenCalledOnce();
    wc.emit("destroyed");
    expect(powerMonitor.listenerCount("suspend")).toBe(0);
    expect(wc.ipc.listenerCount(PIER.RENDERER_PONG)).toBe(0);
  });
});
