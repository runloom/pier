import { terminalDraftStore } from "../../state/terminal-drafts/index.ts";
import { serializeTerminalOperation } from "./creation/serial.ts";
/** Transfer-lease-aware terminal close/reconcile helpers and addon accessors. */

import type { TerminalCloseOptions } from "@shared/contracts/terminal.ts";
import type { IpcMain, WebContents } from "electron";
import { getTerminalPanelTransfer } from "../../services/panel-transfer/terminal.ts";
import type { TaskService } from "../../services/tasks/service.ts";
import {
  removeTerminalPanelSession,
  retainTerminalPanelSessions,
} from "../../state/terminal-session-state.ts";
import type { AppWindow } from "../../windows/app-window.ts";
import { findInternalWindowId } from "../../windows/identity.ts";
import { foregroundActivityService } from "../foreground-activity.ts";
import { cancelInitialTerminalInput } from "./create-post-actions.ts";
import {
  releaseTerminalCwdForwarding,
  retainTerminalCwdForwarding,
} from "./cwd-forwarding.ts";
import { recordRendererTerminalRoute } from "./debug.ts";
import { terminalFocusCoordinator } from "./focus-coordinator.ts";
import type { NativeAddon } from "./native-addon.ts";
import { fromNativePanelKey, toNativePanelKey } from "./panel-id.ts";
import { nativeTerminalProcesses } from "./process/registry.ts";
import { signalNativeTerminalProcess } from "./process/stop.ts";
import type { RegisteredTerminalTaskLifecycle } from "./task/lifecycle-wiring.ts";
import type { TaskOutputTerminalBindings } from "./task/output-bindings.ts";
import { windowRecordIdFor } from "./window-scope.ts";

let cachedAddon: NativeAddon | null = null;
let boundTaskLifecycle: RegisteredTerminalTaskLifecycle | null = null;
let boundTaskOutputBindings: TaskOutputTerminalBindings | null = null;
let boundTaskService: TaskService | null = null;

export const getTerminalAddon = (): NativeAddon | null => cachedAddon;

export function getTerminalTaskLifecycleForTransfer() {
  return boundTaskLifecycle;
}
export function getTerminalTaskOutputBindingsForTransfer() {
  return boundTaskOutputBindings;
}
export function getTerminalTaskServiceForTransfer() {
  return boundTaskService;
}

export function bindTerminalTransferRuntime(input: {
  addon: NativeAddon | null;
  taskLifecycle: RegisteredTerminalTaskLifecycle | null;
  taskOutputBindings: TaskOutputTerminalBindings | null;
  taskService: TaskService | null;
}): void {
  cachedAddon = input.addon;
  boundTaskLifecycle = input.taskLifecycle;
  boundTaskOutputBindings = input.taskOutputBindings;
  boundTaskService = input.taskService;
}

/** Mid-transfer / post-move source close: succeed without killing the surface. */
export function tryAcknowledgeTransferSourceClose(input: {
  panelId: string;
  win: AppWindow;
  windowId: string | undefined;
}): boolean {
  const transfer = getTerminalPanelTransfer();
  if (
    !(
      input.windowId &&
      transfer?.acknowledgeSourceCloseIdempotent(input.windowId, input.panelId)
    )
  ) {
    return false;
  }
  terminalFocusCoordinator.surfaceWillClose(input.win, input.panelId);
  cancelInitialTerminalInput(input.panelId);
  releaseTerminalCwdForwarding(
    windowRecordIdFor(input.win),
    input.win.id,
    input.panelId
  );
  return true;
}

export function planTransferAwareReconcile(input: {
  activeIds: readonly string[];
  win: AppWindow;
}): {
  isLeasedPanel: (panelId: string) => boolean;
  isNativeKeyLeased: (nativePanelId: string) => boolean;
  retainActiveIds: readonly string[];
  runtimeWindowId: string | undefined;
  transfer: ReturnType<typeof getTerminalPanelTransfer>;
} {
  const transfer = getTerminalPanelTransfer();
  const runtimeWindowId = findInternalWindowId(input.win) ?? undefined;
  const isLeasedPanel = (panelId: string): boolean =>
    Boolean(
      runtimeWindowId && transfer?.isPanelLeased(runtimeWindowId, panelId)
    );
  const retainActiveIds =
    runtimeWindowId && transfer
      ? transfer.retainedPanelIdsForWindow(runtimeWindowId, input.activeIds)
      : input.activeIds;
  return {
    isLeasedPanel,
    isNativeKeyLeased: (nativePanelId) =>
      transfer?.isNativeKeyLeased(nativePanelId) === true,
    retainActiveIds,
    runtimeWindowId,
    transfer,
  };
}

export function registerTerminalTransferGuardIpc(opts: {
  addon: NativeAddon | null;
  ipcMain: IpcMain;
  taskLifecycle: RegisteredTerminalTaskLifecycle;
  taskOutputBindings: TaskOutputTerminalBindings | null;
  taskService?: TaskService | undefined;
  windowFromWebContents: (webContents: WebContents) => AppWindow | null;
}): void {
  const {
    addon,
    ipcMain,
    taskLifecycle,
    taskOutputBindings,
    taskService,
    windowFromWebContents,
  } = opts;

  ipcMain.handle(
    "pier:terminal:close",
    async (
      event,
      panelId: string,
      options?: TerminalCloseOptions | undefined
    ) => {
      const win = windowFromWebContents(event.sender);
      if (!win) {
        throw new Error("terminal window is unavailable");
      }
      const windowId = findInternalWindowId(win) ?? undefined;
      const sessionScope = windowRecordIdFor(win);
      recordRendererTerminalRoute(win, "close", panelId);
      if (tryAcknowledgeTransferSourceClose({ panelId, win, windowId })) return;
      const nativePanelId = toNativePanelKey(win, panelId);
      nativeTerminalProcesses.cancelCreation(nativePanelId);
      return serializeTerminalOperation(nativePanelId, async () => {
        try {
          const process = nativeTerminalProcesses.get(nativePanelId);
          if (!addon) throw new Error("native terminal service is unavailable");
          // Complete physical cleanup before deleting session/activity ownership.
          cancelInitialTerminalInput(panelId);
          if (process) nativeTerminalProcesses.markClosing(process);
          if (process?.created && !process.closed && !process.exited) {
            // Signal without waiting for TERM grace; closeTerminal reaps on IO.
            signalNativeTerminalProcess(addon, process, true);
          }
          if (
            process &&
            (!nativeTerminalProcesses.isCurrent(process) ||
              process.nativePanelId !== nativePanelId)
          )
            throw new Error("terminal changed during close; retry");
          const closed = addon.closeTerminal(nativePanelId);
          if (!closed && addon.readViewportText?.(nativePanelId) !== null)
            throw new Error("native terminal close failed; output retained");
          if (process) nativeTerminalProcesses.closed(process);
          if (options?.reason === "relaunch") {
            // relaunch = 同 panel 换 pty, 不是面板死亡。TaskRuns 仍持有 panel
            // 映射，RuntimeControl / tab overlay 不依赖 FA task slot。
            taskLifecycle.ignoreNextNativeUserClose(panelId, windowId);
          } else {
            foregroundActivityService.panelClosed(panelId, String(win.id));
            taskService?.markPanelClosed(panelId, windowId);
            taskLifecycle.releasePanel(panelId, windowId);
          }
          taskOutputBindings?.detach(nativePanelId);
          terminalFocusCoordinator.surfaceWillClose(win, panelId);
          // 面板关闭时清 initial-input gate 的 pending 定时器，防止 pty 已死
          // 但 fallback timer 仍尝试注入到不存在的 panel。
          cancelInitialTerminalInput(panelId);
          if (options?.reason !== "relaunch") {
            releaseTerminalCwdForwarding(sessionScope, win.id, panelId);
          }
          await removeTerminalPanelSession(sessionScope, panelId);
          if (options?.reason !== "relaunch")
            await terminalDraftStore().remove(sessionScope, panelId);
        } finally {
          nativeTerminalProcesses.cancelCreation(nativePanelId);
        }
      });
    }
  );

  ipcMain.on("pier:terminal:reconcile", (event, activeIds: string[]) => {
    if (!addon) {
      return;
    }
    const win = windowFromWebContents(event.sender);
    if (!win) {
      return;
    }
    recordRendererTerminalRoute(win, "reconcile", null, {
      count: activeIds.length,
    });
    const prefix = `${win.id}::`;
    const protectedIds = new Set(activeIds);
    const transfer = getTerminalPanelTransfer();
    for (const process of nativeTerminalProcesses.values()) {
      const key = process.nativePanelId;
      if (process.closed || !key.startsWith(prefix)) continue;
      const id = fromNativePanelKey(key);
      // No renderer was listening for this ordinary shell's exit, and no
      // restored tab will claim it. Let native reconcile retire its surface.
      if (
        process.closeOnExit &&
        process.exited &&
        !protectedIds.has(id) &&
        !process.transferring &&
        !transfer?.isNativeKeyLeased(key)
      ) {
        nativeTerminalProcesses.closed(process);
        terminalFocusCoordinator.surfaceWillClose(win, id);
        taskLifecycle.releasePanel(id, findInternalWindowId(win) ?? undefined);
        releaseTerminalCwdForwarding(windowRecordIdFor(win), win.id, id);
        continue;
      }
      protectedIds.add(id);
    }
    const { isLeasedPanel, isNativeKeyLeased, retainActiveIds } =
      planTransferAwareReconcile({ activeIds: [...protectedIds], win });
    foregroundActivityService.retainPanels(String(win.id), retainActiveIds);
    // 仅在有明确 active 集合时 GC session。空数组常见于 layout 应用前/中，
    // 此时删 running+resume 会毁掉可恢复会话；单 panel 关闭已走 removeSession。
    if (activeIds.length > 0) {
      const sessionScope = windowRecordIdFor(win);
      retainTerminalCwdForwarding(sessionScope, retainActiveIds);
      retainTerminalPanelSessions(sessionScope, retainActiveIds, {
        isLeased: isLeasedPanel,
      }).catch((err) => {
        console.error("[pier-terminal-session-gc] failed:", err);
      });
    }
    try {
      const reconcileNativeIds = retainActiveIds.map((id) =>
        toNativePanelKey(win, id)
      );
      taskOutputBindings?.retainWindow(win.id, reconcileNativeIds, {
        isLeased: isNativeKeyLeased,
      });
      addon.reconcileTerminals(win.getNativeWindowHandle(), reconcileNativeIds);
    } catch (err) {
      console.error("[pier-terminal-reconcile] failed:", err);
    }
  });
}
