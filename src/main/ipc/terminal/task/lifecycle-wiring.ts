import { matchAgentCommand } from "@shared/agent-command-detection.ts";
import { PIER_BROADCAST } from "@shared/ipc-channels.ts";
import { isSuspendedJobExitCode } from "../../../services/foreground-activity/entry.ts";
import {
  patchTerminalPanelTab,
  patchTerminalPanelTaskStatus,
  updateTerminalPanelTitle,
} from "../../../state/terminal-session-state.ts";
import {
  findAppWindowByElectronId,
  findInternalWindowId,
} from "../../../windows/identity.ts";
import { foregroundActivityService } from "../../foreground-activity.ts";
import { persistAgentProcessExit } from "../agent-process-exit.ts";
import { recordNativeTerminalRoute } from "../debug.ts";
import { forwardToWindow } from "../forwarding.ts";
import type { NativeAddon } from "../native-addon.ts";
import { fromNativePanelKey } from "../panel-id.ts";
import { nativeTerminalProcesses } from "../process/registry.ts";
import { windowRecordIdFor } from "../window-scope.ts";
import {
  isDismissingTerminal,
  recordNativeProcessExit,
  shouldKeepTerminalTabOnProcessExit,
} from "./exit-forward.ts";
import { parseTaskExitTitle } from "./exit-title.ts";
import {
  createTerminalTaskLifecycle,
  type ExitCodeHintArgs,
  type TerminalPanelSurface,
} from "./lifecycle.ts";

const suppressedSurfaceClosePanelIds = new Set<string>();
/** Last OSC title forwarded per panel — shells often re-set the same title on precmd. */
const lastForwardedTitleByPanel = new Map<string, string>();

export function suppressNextTerminalSurfaceClose(
  nativePanelId: string
): () => void {
  suppressedSurfaceClosePanelIds.add(nativePanelId);
  return () => {
    suppressedSurfaceClosePanelIds.delete(nativePanelId);
  };
}

export function resetTerminalTitleForwardingForTests(): void {
  lastForwardedTitleByPanel.clear();
}

export interface RegisteredTerminalTaskLifecycle {
  completeFromExitCodeHint(args: ExitCodeHintArgs): Promise<boolean>;
  getCurrentLifecycleId(
    panelId: string,
    windowId?: string | undefined
  ): string | undefined;
  ignoreNextNativeUserClose(
    panelId: string,
    windowId?: string | undefined
  ): void;
  isTaskSurface(panelId: string, windowId?: string | undefined): boolean;
  moveOwner(input: {
    lifecycleId?: string | undefined;
    panelId: string;
    sourceWindowId: string;
    targetWindowId: string;
  }): void;
  releasePanel(panelId: string, windowId?: string | undefined): void;
  resetPanel(
    panelId: string,
    lifecycleId: string,
    windowId?: string | undefined,
    surface?: TerminalPanelSurface | undefined
  ): void;
}

export function registerTerminalTaskLifecycleForwarding(
  addon: NativeAddon | null,
  options: {
    completeTaskPanel?:
      | ((
          panelId: string,
          exitCode: number,
          lifecycleId: string,
          windowId?: string | undefined
        ) => Promise<unknown>)
      | undefined;
    isTaskStopRequested?:
      | ((panelId: string, windowId?: string | undefined) => boolean)
      | undefined;
    markTaskPanelClosed?:
      | ((panelId: string, windowId?: string | undefined) => void)
      | undefined;
    shouldRetainSurfaceOnProcessExit?:
      | ((
          panelId: string,
          windowId?: string | undefined,
          sessionWindowId?: string | undefined
        ) => boolean)
      | undefined;
  } = {}
): RegisteredTerminalTaskLifecycle {
  const lifecycle = createTerminalTaskLifecycle({
    completePanel: (panelId, exitCode, lifecycleId, windowId) =>
      options.completeTaskPanel?.(panelId, exitCode, lifecycleId, windowId) ??
      Promise.resolve(null),
    markPanelClosed: (panelId, windowId) =>
      options.markTaskPanelClosed?.(panelId, windowId),
    isStopRequested: (panelId, windowId) =>
      options.isTaskStopRequested?.(panelId, windowId) ?? false,
    now: () => Date.now(),
    patchTab: patchTerminalPanelTab,
    patchTaskStatus: patchTerminalPanelTaskStatus,
    sessionScopeForBrowserWindow: (browserWindowId) => {
      const win = findAppWindowByElectronId(browserWindowId);
      return win && !win.isDestroyed() ? windowRecordIdFor(win) : null;
    },
  });

  addon?.setCommandFinishedForwardCallback?.(
    (id, panelId, lifecycleId, exitCode) => {
      const normalizedExitCode = exitCode < 0 ? 1 : exitCode;
      recordNativeTerminalRoute(id, "command-finished", panelId, {
        exitCode: normalizedExitCode,
      });
      const rawPanelId = fromNativePanelKey(panelId);
      const targetWindow = findAppWindowByElectronId(id);
      const windowId = targetWindow
        ? (findInternalWindowId(targetWindow) ?? undefined)
        : undefined;
      if (
        !lifecycle.isCurrentLifecycle({
          lifecycleId,
          panelId: rawPanelId,
          windowId,
        })
      ) {
        return;
      }
      // A launched agent owns the whole PTY. OSC command boundaries may come
      // from its login rc or nested shells; only PTY exit ends that agent.
      if (lifecycle.isAgentSurface(rawPanelId, windowId)) {
        return;
      }
      // Ordinary shells still use OSC to detect manually launched agents.
      // Keep the original code so Ctrl+Z (145–148) does not end a suspended job.
      const shellSurface = !lifecycle.isTaskSurface(rawPanelId, windowId);
      if (shellSurface) {
        foregroundActivityService.commandFinished(
          rawPanelId,
          exitCode,
          String(id)
        );
        if (
          !(
            isSuspendedJobExitCode(exitCode) ||
            foregroundActivityService.hasAgentPresence(rawPanelId, String(id))
          )
        ) {
          addon?.setTerminalRetainAfterExit?.(panelId, lifecycleId, false);
        }
      }
      if (
        shellSurface &&
        targetWindow &&
        exitCode >= 0 &&
        !isSuspendedJobExitCode(exitCode)
      ) {
        persistAgentProcessExit(targetWindow, rawPanelId, exitCode);
      }
      if (lifecycle.isTaskSurface(rawPanelId, windowId)) {
        // Interactive task: command_finished can fire for rc / clear / the
        // first `;` fragment. Record the hint and wait for OSC or PTY exit.
        lifecycle.recordExitCodeHint({
          browserWindowId: id,
          code: normalizedExitCode,
          lifecycleId,
          panelId: rawPanelId,
          source: "shell-command-finished",
          ...(targetWindow ? { windowId } : {}),
        });
        return;
      }
      if (exitCode >= 0) {
        lifecycle
          .completeFromExitCodeHint({
            browserWindowId: id,
            code: exitCode,
            lifecycleId,
            panelId: rawPanelId,
            source: "shell-command-finished",
            ...(targetWindow ? { windowId } : {}),
          })
          .catch((err) => {
            console.error(
              "[pier-task-lifecycle:command-finished] failed:",
              err
            );
          });
        return;
      }
      lifecycle.recordExitCodeHint({
        browserWindowId: id,
        code: normalizedExitCode,
        lifecycleId,
        panelId: rawPanelId,
        source: "shell-command-finished",
        ...(targetWindow ? { windowId } : {}),
      });
    }
  );

  addon?.setCommandStartedForwardCallback?.(
    (id, panelId, lifecycleId, commandLine) => {
      const agentId = matchAgentCommand(commandLine);
      recordNativeTerminalRoute(id, "command-started", panelId, {
        commandLine,
        matchedAgent: agentId,
      });
      const rawPanelId = fromNativePanelKey(panelId);
      const targetWindow = findAppWindowByElectronId(id);
      if (!targetWindow || targetWindow.isDestroyed()) {
        return;
      }
      const windowId = findInternalWindowId(targetWindow) ?? undefined;
      if (
        lifecycle.isAgentSurface(rawPanelId, windowId) ||
        lifecycle.isTaskSurface(rawPanelId, windowId) ||
        !lifecycle.isCurrentLifecycle({
          lifecycleId,
          panelId: rawPanelId,
          windowId,
        })
      ) {
        return;
      }
      // ghostty OSC 133 C 命令行文本 → matchAgentCommand 词元识别 → 先验点亮
      // agent entry。hook 生效前就有 icon 状态，等价 loomdesk 的 L1 shell
      // integration commandLine 检测。
      //
      // windowId 用 electron BrowserWindow.id 字符串（不是内部 UUID）——聚合器
      // 广播时对 session.windowId 做 Number()，然后交给 forwardToWindow；UUID
      // 会变 NaN。HTTP `PIER_WINDOW_ID = String(win.id)` 已经是同一约定。
      foregroundActivityService.ingestCommandStarted(
        rawPanelId,
        String(id),
        commandLine,
        agentId
      );
      if (agentId) {
        addon?.setTerminalRetainAfterExit?.(panelId, lifecycleId, true);
      }
    }
  );

  addon?.setChildExitedForwardCallback?.(
    (id, panelId, lifecycleId, exitCode, runtimeMs) => {
      recordNativeTerminalRoute(id, "child-exited", panelId, {
        exitCode,
        runtimeMs,
      });
      const rawPanelId = fromNativePanelKey(panelId);
      const targetWindow = findAppWindowByElectronId(id);
      const windowId = targetWindow
        ? (findInternalWindowId(targetWindow) ?? undefined)
        : undefined;
      if (
        !lifecycle.isCurrentLifecycle({
          lifecycleId,
          panelId: rawPanelId,
          windowId,
        })
      ) {
        return;
      }
      const process = nativeTerminalProcesses.getForCallback(id, panelId);
      recordNativeProcessExit(
        nativeTerminalProcesses,
        process,
        panelId,
        lifecycleId,
        exitCode
      );
      const dismissing = isDismissingTerminal(process);
      // Explicit close destroys the view. End-copy inject races it and the
      // toast tells the user to close a tab they already closed.
      if (!dismissing) {
        forwardToWindow(
          id,
          PIER_BROADCAST.TERMINAL_CHILD_EXITED,
          {
            exitCode,
            lifecycleId,
            generation: process?.generation,
            endReason: process?.stopping ? "stopped" : "exited",
            panelId: rawPanelId,
            runtimeMs,
          },
          "pier-child-exited"
        );
      }
      // Retained surfaces may stay open after PTY exit. Clear process evidence
      // here even when the CLI never emitted SessionEnd or shell integration.
      if (!lifecycle.isTaskSurface(rawPanelId, windowId)) {
        foregroundActivityService.ptyExited(rawPanelId, String(id));
        if (!dismissing && targetWindow) {
          persistAgentProcessExit(
            targetWindow,
            rawPanelId,
            exitCode,
            lifecycleId
          );
        }
      }
      if (dismissing || !lifecycleId) {
        return;
      }
      const childCode = exitCode < 0 ? 1 : exitCode;
      lifecycle
        .completeFromExitCodeHint({
          browserWindowId: id,
          code: childCode,
          lifecycleId,
          panelId: rawPanelId,
          source: "pty-child-exited",
          ...(targetWindow ? { windowId } : {}),
        })
        .catch((err) => {
          console.error("[pier-task-lifecycle:child-exited] failed:", err);
        });
    }
  );

  addon?.setProcessClosedForwardCallback?.(
    (id, panelId, lifecycleId, processAlive) => {
      recordNativeTerminalRoute(id, "process-closed", panelId, {
        processAlive,
      });
      const rawPanelId = fromNativePanelKey(panelId);
      const targetWindow = findAppWindowByElectronId(id);
      const windowId = targetWindow
        ? (findInternalWindowId(targetWindow) ?? undefined)
        : undefined;
      if (
        !lifecycle.isCurrentLifecycle({
          lifecycleId,
          panelId: rawPanelId,
          windowId,
        })
      ) {
        return;
      }
      const process = nativeTerminalProcesses.getForCallback(id, panelId);
      const dismissing = isDismissingTerminal(process);
      // Snapshot before ptyExited: OSC-detected agents live in FA, not session.
      const hadAgentPresence = foregroundActivityService.hasAgentPresence(
        rawPanelId,
        String(id)
      );
      // pty 进程退出 ≠ 面板关闭：task 面板保留终态 activity（tab 退出
      // chrome 单源）, 其余面板照旧清理。真正的面板关闭走 pier:terminal:close。
      if (processAlive === false) {
        recordNativeProcessExit(
          nativeTerminalProcesses,
          process,
          panelId,
          lifecycleId
        );
        foregroundActivityService.ptyExited(rawPanelId, String(id));
      }
      if (
        !(dismissing || lifecycle.isTaskSurface(rawPanelId, windowId)) &&
        targetWindow &&
        processAlive === false
      ) {
        persistAgentProcessExit(
          targetWindow,
          rawPanelId,
          undefined,
          lifecycleId
        );
      }
      // 普通 shell：转发 SURFACE_CLOSE，由 renderer 关 panel。
      // 任务 / 智能体 / 停止：保留终态，不转发。
      // processAlive=true 是宿主主动关闭 native surface 的回声，不得再次请求关闭。
      const sessionWindowId = targetWindow
        ? windowRecordIdFor(targetWindow)
        : undefined;
      const retainSurface = shouldKeepTerminalTabOnProcessExit({
        hadAgentPresence,
        isAgentSurface: lifecycle.isAgentSurface(rawPanelId, windowId),
        isTaskSurface: lifecycle.isTaskSurface(rawPanelId, windowId),
        process,
        shouldRetainFromOwner:
          options.shouldRetainSurfaceOnProcessExit?.(
            rawPanelId,
            windowId,
            sessionWindowId
          ) === true,
      });
      if (
        processAlive === false &&
        !retainSurface &&
        !suppressedSurfaceClosePanelIds.delete(panelId)
      ) {
        // A recovery document has no close listener. Never adopt this dead
        // shell when the saved tab next claims its surface.
        if (process) process.closeOnExit = true;
        forwardToWindow(
          id,
          PIER_BROADCAST.TERMINAL_SURFACE_CLOSE_REQUEST,
          { panelId: rawPanelId },
          "pier-terminal-surface-close"
        );
      }
      if (dismissing) {
        return;
      }
      lifecycle
        .completeFromNativeProcessClose({
          browserWindowId: id,
          lifecycleId,
          panelId: rawPanelId,
          processAlive,
          ...(targetWindow ? { windowId } : {}),
        })
        .catch((err) => {
          console.error("[pier-task-lifecycle:process-closed] failed:", err);
        });
    }
  );

  addon?.setTitleForwardCallback((id, panelId, lifecycleId, title) => {
    recordNativeTerminalRoute(id, "title", panelId, { title });
    const rawPanelId = fromNativePanelKey(panelId);
    const targetWindow = findAppWindowByElectronId(id);
    const windowId = targetWindow
      ? (findInternalWindowId(targetWindow) ?? undefined)
      : undefined;
    if (
      !lifecycle.isCurrentLifecycle({
        lifecycleId,
        panelId: rawPanelId,
        windowId,
      })
    ) {
      return;
    }
    const taskExitCode = parseTaskExitTitle(title);
    if (taskExitCode !== null) {
      lifecycle
        .completeFromExitCodeHint({
          browserWindowId: id,
          code: taskExitCode,
          lifecycleId,
          panelId: rawPanelId,
          source: "task-exit-marker",
          ...(targetWindow ? { windowId } : {}),
        })
        .catch((err) => {
          console.error("[pier-task-lifecycle:title-exit] failed:", err);
        });
      return;
    }
    if (targetWindow && !targetWindow.isDestroyed()) {
      const sessionScope = windowRecordIdFor(targetWindow);
      updateTerminalPanelTitle(sessionScope, rawPanelId, title).catch((err) => {
        console.error("[pier-title-persist] failed:", err);
      });
    }
    if (lastForwardedTitleByPanel.get(rawPanelId) === title) {
      return;
    }
    lastForwardedTitleByPanel.set(rawPanelId, title);
    forwardToWindow(
      id,
      PIER_BROADCAST.TERMINAL_TITLE_CHANGED,
      { panelId: rawPanelId, title },
      "pier-title-forward"
    );
  });

  return lifecycle;
}
