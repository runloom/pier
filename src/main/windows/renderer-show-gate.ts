import { randomUUID } from "node:crypto";
import { PIER } from "@shared/ipc-channels.ts";
import { app, ipcMain } from "electron";
import { type AppWindow, unavailableWorkspaces } from "./app-window.ts";

const RENDERER_BOOT_TIMEOUT_MS = 15_000;

export interface RendererShowGate {
  cancel(): void;
  /** Show native chrome without waiting for boot or dropping the show-hold. */
  forceReveal(): void;
  hasShown(): boolean;
  holdUntilReleased(reason: string): void;
  /** Re-arm boot handshake without navigating (caller loads the app entry). */
  rearmBoot(): void;
  releaseHold(reason: string): void;
  setReadyTimeoutHandler(handler: () => void): void;
}

export function createRendererShowGate(input: {
  recordId: string;
  showInactive: boolean;
  window: AppWindow;
  windowId: string;
}): RendererShowGate {
  const { recordId, showInactive, window, windowId } = input;
  let bootChallenge: string | null = null;
  let bootTimer: ReturnType<typeof setTimeout> | null = null;
  let didForceReveal = false;
  let didShow = false;
  let pendingShow = false;
  const holds = new Set<string>();
  let onReadyTimeout: () => void = () => undefined;

  const trace = (event: string, extra: Record<string, unknown> = {}) => {
    if (process.env.PIER_STARTUP_TRACE !== "1") return;
    console.info("[window-startup]", { event, recordId, windowId, ...extra });
  };
  const clearListeners = () => {
    ipcMain.off(PIER.WINDOW_RENDERER_BOOT_REQUEST, handleRendererBootRequest);
    ipcMain.off(PIER.WINDOW_RENDERER_READY, handleRendererReady);
  };
  const cancel = () => {
    if (bootTimer) clearTimeout(bootTimer);
    bootChallenge = null;
    bootTimer = null;
    clearListeners();
  };
  const raiseActive = () => {
    if (process.platform === "darwin") app.focus?.({ steal: true });
    window.host.show();
    window.focus();
    window.webContents.focus();
  };
  const performShow = () => {
    if (didShow) return;
    didShow = true;
    pendingShow = false;
    cancel();
    if (window.isDestroyed()) return;
    window.webContents.setBackgroundThrottling(true);
    window.host.setOpacity(1);
    if (didForceReveal) {
      trace("show", { showMode: "already-revealed" });
      return;
    }
    trace("show", { showMode: showInactive ? "inactive" : "active" });
    if (showInactive) window.host.showInactive();
    else raiseActive();
  };
  const showOnce = () => {
    if (didShow) return;
    if (holds.size > 0) {
      pendingShow = true;
      trace("show-held", { holds: [...holds] });
      return;
    }
    performShow();
  };
  function handleRendererReady(
    event: Electron.IpcMainEvent,
    challenge: unknown
  ): void {
    if (
      event.sender !== window.webContents ||
      typeof challenge !== "string" ||
      challenge !== bootChallenge
    ) {
      return;
    }
    trace("boot-ready");
    unavailableWorkspaces.delete(window);
    if (didShow) cancel();
    else showOnce();
  }
  function handleRendererBootRequest(event: Electron.IpcMainEvent): void {
    if (event.sender !== window.webContents || bootChallenge !== null) return;
    bootChallenge = randomUUID();
    try {
      window.webContents.send(
        PIER.WINDOW_RENDERER_BOOT_CHALLENGE,
        bootChallenge
      );
    } catch (error) {
      console.error("[window-startup] boot challenge failed:", error);
      cancel();
      onReadyTimeout();
      return;
    }
    trace("boot-challenge");
  }
  const arm = () => {
    bootChallenge = null;
    ipcMain.on(PIER.WINDOW_RENDERER_BOOT_REQUEST, handleRendererBootRequest);
    ipcMain.on(PIER.WINDOW_RENDERER_READY, handleRendererReady);
  };
  const startBootDeadline = () => {
    bootTimer = setTimeout(() => {
      const payload = {
        holds: [...holds],
        recordId,
        showMode: showInactive ? "inactive" : "active",
        windowId,
      };
      console.error("[window-startup] renderer boot timed out", payload);
      trace("boot-timeout", payload);
      // Hold period: warn only, do not show while transfer still owns visibility.
      if (holds.size > 0) {
        return;
      }
      cancel();
      onReadyTimeout();
    }, RENDERER_BOOT_TIMEOUT_MS);
  };
  // renderer 首个可用界面挂载后主动请求 challenge。窗口可见性的依据是实际
  // UI 挂载，而不是 WebContentsView 初始 about:blank 与目标文档之间存在竞态的
  // dom-ready 事件。每次重试重新 arm，旧 challenge 无法通过新一轮校验。
  arm();
  startBootDeadline();
  const rearmBoot = () => {
    cancel();
    pendingShow = false;
    unavailableWorkspaces.add(window);
    arm();
    startBootDeadline();
  };

  return {
    cancel,
    forceReveal: () => {
      if (window.isDestroyed()) {
        return;
      }
      didForceReveal = true;
      window.host.setOpacity(1);
      raiseActive();
    },
    hasShown: () => didShow,
    holdUntilReleased: (reason) => {
      holds.add(reason);
      trace("hold", { reason, holds: [...holds] });
    },
    rearmBoot,
    releaseHold: (reason) => {
      if (!holds.delete(reason)) {
        return;
      }
      trace("release-hold", { reason, holds: [...holds] });
      if (pendingShow && holds.size === 0) {
        performShow();
      }
    },
    setReadyTimeoutHandler: (handler) => {
      onReadyTimeout = handler;
    },
  };
}
