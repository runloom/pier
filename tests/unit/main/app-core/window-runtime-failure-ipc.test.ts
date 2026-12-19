import { nativeTerminalProcesses } from "@main/ipc/terminal/process/registry.ts";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  error: vi.fn(),
  fromWebContents: vi.fn(),
  handle: vi.fn(),
  on: vi.fn(),
  warn: vi.fn(),
}));

vi.mock("@shared/logger.ts", () => ({
  createLogger: () => ({ error: mocks.error, warn: mocks.warn }),
}));
vi.mock("@main/services/panel-transfer/terminal.ts", () => ({
  getTerminalPanelTransfer: () => ({
    isNativeKeyLeased: (id: string) => id === "42::leased",
  }),
}));
vi.mock("@main/windows/manager.ts", () => ({
  windowManager: {
    close: vi.fn(),
    findInternalIdByWindow: vi.fn(),
    fromWebContents: mocks.fromWebContents,
  },
}));
vi.mock("@main/windows/identity.ts", () => ({
  findWindowContext: () => ({
    recordId: "record-main",
    windowId: "main",
  }),
}));

import { registerWindowIpc } from "@main/ipc/window.ts";

describe("window renderer runtime failure IPC", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.fromWebContents.mockReturnValue({ id: 42 });
  });

  it("persists a bounded report only for a known Pier window", () => {
    registerWindowIpc({ handle: mocks.handle, on: mocks.on } as never);
    const listener = mocks.on.mock.calls.find(
      ([channel]) => channel === "pier://window:renderer-runtime-failure"
    )?.[1] as ((event: unknown, payload: unknown) => void) | undefined;
    expect(listener).toBeTypeOf("function");

    listener?.(
      { sender: { id: 7 } },
      {
        message: "render failed",
        name: "TypeError",
        stack: "TypeError: render failed",
      }
    );
    expect(mocks.error).toHaveBeenCalledWith("React root failed", {
      message: "render failed",
      name: "TypeError",
      recordId: "record-main",
      stack: "TypeError: render failed",
      windowId: "main",
    });
    expect(mocks.warn).not.toHaveBeenCalled();

    mocks.fromWebContents.mockReturnValueOnce(null);
    listener?.({ sender: { id: 8 } }, { message: "foreign", name: "Error" });
    expect(mocks.warn).toHaveBeenCalledWith(
      "Dropped renderer runtime failure: unknown window",
      { senderId: 8 }
    );

    listener?.({ sender: { id: 7 } }, { message: "", name: "Error" });
    expect(mocks.warn).toHaveBeenCalledWith(
      "Dropped renderer runtime failure: invalid payload",
      { senderId: 7 }
    );
    expect(mocks.error).toHaveBeenCalledOnce();
  });

  it("reports only the sender's live, non-transferring terminals for layout recovery", () => {
    mocks.fromWebContents.mockReturnValue({ id: 42, isFocused: () => true });
    registerWindowIpc({ handle: mocks.handle, on: mocks.on } as never);
    const getContext = mocks.handle.mock.calls.find(
      ([channel]) => channel === "pier://window:context"
    )?.[1];
    const ids = [
      "42::live",
      "42::leased",
      "42::moving",
      "42::exited",
      "42::closed",
      "42::closing",
      "42::creating",
      "421::other",
    ];
    for (const id of ids) {
      const receipt = nativeTerminalProcesses.begin(id);
      if (id !== "42::creating") nativeTerminalProcesses.created(receipt);
      if (id === "42::moving")
        nativeTerminalProcesses.setTransferring(receipt, true);
      if (id === "42::exited")
        nativeTerminalProcesses.exited(id, receipt.lifecycleId, 0);
      if (id === "42::closed") nativeTerminalProcesses.closed(receipt);
      if (id === "42::closing") nativeTerminalProcesses.markClosing(receipt);
    }
    expect(getContext({ sender: { id: 7 } })).toMatchObject({
      liveTerminalPanelIds: ["live"],
    });
    nativeTerminalProcesses.closeWindow(42);
    nativeTerminalProcesses.closeWindow(421);
    expect(
      getContext({ sender: { id: 7 } }).liveTerminalPanelIds
    ).toBeUndefined();
  });

  it("reloads the sender webContents for soft renderer recovery", async () => {
    registerWindowIpc({ handle: mocks.handle, on: mocks.on } as never);
    const listener = mocks.handle.mock.calls.find(
      ([channel]) => channel === "pier://window:reload"
    )?.[1] as
      | ((event: {
          sender: { isDestroyed: () => boolean; reload: () => void };
        }) => void)
      | undefined;
    expect(listener).toBeTypeOf("function");

    const reload = vi.fn();
    listener?.({
      sender: { isDestroyed: () => false, reload },
    });
    expect(reload).toHaveBeenCalledOnce();

    expect(() =>
      listener?.({
        sender: { isDestroyed: () => true, reload },
      })
    ).toThrow(/destroyed/i);
    expect(reload).toHaveBeenCalledOnce();
  });
});
