import { installRendererBootHandshake } from "@preload/renderer-boot-handshake.ts";
import { describe, expect, it, vi } from "vitest";

function fixture() {
  const listeners = new Map<string, (event: unknown, id: unknown) => void>();
  const ipcRenderer = {
    on: vi.fn(
      (channel: string, listener: (event: unknown, id: unknown) => void) => {
        listeners.set(channel, listener);
        return ipcRenderer;
      }
    ),
    send: vi.fn(),
  };
  const mounted = installRendererBootHandshake(ipcRenderer as never);
  return {
    challenge: (value: unknown) =>
      listeners.get("pier://window:renderer-boot-challenge")?.({}, value),
    probe: (id: unknown) => listeners.get("pier://renderer:ping")?.({}, id),
    ipcRenderer,
    mounted,
  };
}

describe("renderer boot handshake", () => {
  it("answers only valid liveness challenges without acknowledging an unmounted app", () => {
    const { challenge, probe, ipcRenderer } = fixture();
    challenge("pending-boot");
    probe("pending-boot");
    probe({});
    probe(17);
    expect(ipcRenderer.send.mock.calls).toEqual([["pier://renderer:pong", 17]]);
  });

  it("acknowledges a challenge that arrives after the shell mounts", () => {
    const { challenge, ipcRenderer, mounted } = fixture();
    mounted();
    expect(ipcRenderer.send).toHaveBeenCalledWith(
      "pier://window:renderer-boot-request"
    );
    challenge("navigation-2");

    expect(ipcRenderer.send).toHaveBeenCalledWith(
      "pier://window:renderer-ready",
      "navigation-2"
    );
  });

  it("waits for the shell when the challenge arrives first", () => {
    const { challenge, ipcRenderer, mounted } = fixture();
    challenge("navigation-2");
    expect(ipcRenderer.send).not.toHaveBeenCalled();

    mounted();

    expect(ipcRenderer.send).toHaveBeenNthCalledWith(
      1,
      "pier://window:renderer-boot-request"
    );
    expect(ipcRenderer.send).toHaveBeenCalledWith(
      "pier://window:renderer-ready",
      "navigation-2"
    );
  });

  it("ignores malformed and already acknowledged challenges", () => {
    const { challenge, ipcRenderer, mounted } = fixture();
    mounted();
    challenge(1);
    challenge("");
    challenge("navigation-2");
    mounted();

    expect(ipcRenderer.send).toHaveBeenCalledTimes(2);
  });
});
