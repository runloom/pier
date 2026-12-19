import { isDeepStrictEqual } from "node:util";
import type {
  NativeFocusIntentResult,
  TerminalCoordinatorDebugSnapshot,
  TerminalFocusApplyResult,
  TerminalHostReason,
  TerminalHostSnapshot,
  TerminalKeyboardFocusTarget,
  TerminalNativeApplyResult,
  TerminalNativeWindowState,
} from "@shared/contracts/terminal.ts";
import { computeEffectiveKeyboardTarget } from "@shared/terminal-keyboard-target.ts";
import {
  clearTerminalResourceSessionsForWindow,
  registerTerminalResourceSession,
  unregisterTerminalResourceSession,
} from "../../services/pier-resource/terminal-session-registry.ts";
import type { AppWindow } from "../../windows/app-window.ts";
import { isTerminalHostSnapshot } from "./host-snapshot-validation.ts";

/** 超出上限的阴影层数截断：一层装饰过度不能冻结整窗洞遮罩。 */
const MAX_SHADOW_LAYERS = 16;

import type { NativeAddon } from "./native-addon.ts";
import { fromNativePanelKey, toNativePanelKey } from "./panel-id.ts";

interface WindowRecord {
  desired: TerminalHostSnapshot | null;
  dirty: boolean;
  effective: TerminalNativeWindowState | null;
  lastError: string | null;
  lastSuccessfulNativeApplySequence: number;
  lastSuccessfulRendererSequence: number | null;
  readyPanelIds: Set<string>;
  win: AppWindow;
  windowFocused: boolean;
}

function unavailableResult(
  record: WindowRecord | null,
  error: string | null
): TerminalFocusApplyResult {
  return {
    effective: record?.effective ?? null,
    error,
    nativeStatus: null,
    rendererSequence: record?.desired?.rendererSequence ?? null,
    shouldAck: false,
    status: "unavailable",
    webContentsFocused: false,
  };
}

export class TerminalFocusCoordinator {
  private addon: NativeAddon | null = null;
  private nextNativeApplySequence = 1;
  private readonly records = new Map<number, WindowRecord>();

  configureNativeAddon(addon: NativeAddon | null): void {
    this.addon = addon;
    for (const record of this.records.values()) {
      record.dirty = true;
    }
  }

  acceptRendererSnapshot(
    win: AppWindow,
    snapshot: TerminalHostSnapshot
  ): TerminalFocusApplyResult {
    const existing = this.records.get(win.id) ?? null;
    if (win.isDestroyed()) {
      return unavailableResult(existing, "destroyed-window");
    }
    const record = this.recordFor(win);
    if (!isTerminalHostSnapshot(snapshot)) {
      record.lastError = "invalid-host-snapshot";
      return {
        ...unavailableResult(record, "invalid-host-snapshot"),
        status: "error",
      };
    }
    // 阴影层数超限的浮层截断到上限，不拒整份快照（拒了会让全窗洞遮罩停更）。
    const sanitized: TerminalHostSnapshot = {
      ...snapshot,
      webOverlayRects: snapshot.webOverlayRects.map((rect) => {
        if (
          rect.shadows === undefined ||
          rect.shadows.length <= MAX_SHADOW_LAYERS
        ) {
          return rect;
        }
        const { shadows, ...rest } = rect;
        return shadows === undefined
          ? rest
          : { ...rest, shadows: shadows.slice(0, MAX_SHADOW_LAYERS) };
      }),
    };

    if (record.desired) {
      if (snapshot.rendererSequence < record.desired.rendererSequence) {
        record.lastError = "stale-renderer-sequence";
        return this.rejectedResult(record, "stale", "stale-renderer-sequence");
      }
      if (snapshot.rendererSequence === record.desired.rendererSequence) {
        if (!isDeepStrictEqual(snapshot, record.desired)) {
          record.lastError = "renderer-sequence-conflict";
          return this.rejectedResult(
            record,
            "conflict",
            "renderer-sequence-conflict"
          );
        }
        if (
          !record.dirty &&
          record.lastSuccessfulRendererSequence === snapshot.rendererSequence
        ) {
          record.lastError = null;
          return {
            effective: record.effective,
            error: null,
            nativeStatus: null,
            rendererSequence: snapshot.rendererSequence,
            shouldAck: true,
            status: "unchanged",
            webContentsFocused: false,
          };
        }
      }
    }

    record.desired = sanitized;
    record.dirty = true;
    return this.reconcile(record, sanitized.reason);
  }

  acceptNativeFocusIntent(
    win: AppWindow,
    nativePanelId: string
  ): NativeFocusIntentResult {
    const rawPanelId = fromNativePanelKey(nativePanelId);
    if (toNativePanelKey(win, rawPanelId) !== nativePanelId) {
      return { ok: false, reason: "cross-window" };
    }
    const record = this.records.get(win.id);
    if (!record || win.isDestroyed()) {
      return { ok: false, reason: "stale" };
    }
    // 拒绝原因写入 lastError：debug 窗口 / readDebug 是定位「点终端不聚焦」
    // 的唯一入口，静默拒绝会让点击激活失败完全不可观测。
    if (!record.readyPanelIds.has(rawPanelId)) {
      record.lastError = "focus-intent-rejected:not-ready";
      return { ok: false, reason: "not-ready" };
    }
    const entry = record.desired?.terminals.find(
      (terminal) => terminal.panelId === rawPanelId
    );
    if (!entry) {
      record.lastError = "focus-intent-rejected:stale";
      return { ok: false, reason: "stale" };
    }
    if (!entry.visible || entry.frame === null) {
      record.lastError = "focus-intent-rejected:hidden";
      return { ok: false, reason: "hidden" };
    }
    // 不在此按 webRequestCount 拒绝：点终端内容必须把 focus-request 送到
    // renderer，由事件路由决定浮层 vs 终端（搜索 yield、菜单靠 blur 关闭、
    // Rich Input takeover 保持键盘）。主进程拦截会让 pier.click 等瞬时 web
    // 请求卡住，表现为菜单不关、终端难聚焦。粘性 web owner 由 renderer 的
    // webRequestIds / focusDisabledPanelIds 在 reconcile 阶段继续持有键盘。
    // 成功时只清掉本路径的拒绝记录，保留 reconcile 等其他来源的 lastError。
    if (record.lastError?.startsWith("focus-intent-rejected:")) {
      record.lastError = null;
    }
    return { ok: true, panelId: rawPanelId };
  }

  setWindowFocused(
    win: AppWindow,
    focused: boolean,
    reason: "window-focus" | "window-blur"
  ): TerminalFocusApplyResult {
    if (win.isDestroyed()) {
      return unavailableResult(
        this.records.get(win.id) ?? null,
        "destroyed-window"
      );
    }
    const record = this.recordFor(win);
    record.windowFocused = focused;
    record.dirty = true;
    return this.reconcile(record, reason);
  }

  surfaceCreated(win: AppWindow, panelId: string): TerminalFocusApplyResult {
    if (win.isDestroyed() || panelId.length === 0) {
      return unavailableResult(
        this.records.get(win.id) ?? null,
        "invalid-surface"
      );
    }
    const record = this.recordFor(win);
    record.readyPanelIds.add(panelId);
    record.dirty = true;
    // 资源账本：surface 就绪即登记（含 create / reload 复用 / transfer adopt）
    registerTerminalResourceSession({
      panelId,
      windowId: String(win.id),
    });
    return this.reconcile(record, "surface-created");
  }

  surfaceWillClose(win: AppWindow, panelId: string): TerminalFocusApplyResult {
    if (win.isDestroyed() || panelId.length === 0) {
      return unavailableResult(
        this.records.get(win.id) ?? null,
        "invalid-surface"
      );
    }
    const record = this.recordFor(win);
    record.readyPanelIds.delete(panelId);
    record.dirty = true;
    unregisterTerminalResourceSession({
      panelId,
      windowId: String(win.id),
    });
    return this.reconcile(record, "surface-closing");
  }

  replay(win: AppWindow, reason: TerminalHostReason): TerminalFocusApplyResult {
    if (win.isDestroyed()) {
      return unavailableResult(
        this.records.get(win.id) ?? null,
        "destroyed-window"
      );
    }
    const record = this.recordFor(win);
    record.dirty = true;
    return this.reconcile(record, reason);
  }

  /** Hide old surfaces and remove overlay holes without retiring live PTYs.
   * The new document reclaims each surface via requestTerminalPresentation. */
  resetRenderer(win: AppWindow): void {
    if (win.isDestroyed()) return;
    const record = this.records.get(win.id);
    if (!record) return;
    record.desired = {
      activePanelId: null,
      activeTerminalPanelId: null,
      basePanel: { kind: "web" },
      focusDisabledPanelIds: [],
      hasMaximizedGroup: false,
      reason: "restore",
      rendererSequence: 0,
      terminals: Array.from(record.readyPanelIds, (panelId) => ({
        frame: null,
        panelId,
        visible: false,
      })),
      webOverlayRects: [],
      webRequestCount: 0,
    };
    this.reconcile(record, "restore");
    // Native apply sequence stays monotonic. Forget only the page's sequence,
    // presentation readiness and input ownership, not the resource ledger.
    this.records.delete(win.id);
  }

  clearWindow(windowId: number): void {
    this.records.delete(windowId);
    // 整窗关闭不走 per-panel surfaceWillClose；必须同步清资源登记，避免 ghost session
    clearTerminalResourceSessionsForWindow(String(windowId));
  }

  readDebug(win: AppWindow): TerminalCoordinatorDebugSnapshot {
    const record = this.records.get(win.id);
    return {
      desired: record?.desired ?? null,
      dirty: record?.dirty ?? false,
      effective: record?.effective ?? null,
      lastError: record?.lastError ?? null,
      lastSuccessfulNativeApplySequence:
        record?.lastSuccessfulNativeApplySequence ?? 0,
      readyPanelIds: [...(record?.readyPanelIds ?? [])].sort(),
    };
  }

  /** Dockview 当前 active panel；尚无 host snapshot 时为 null。 */
  activePanelId(win: AppWindow): string | null {
    return this.records.get(win.id)?.desired?.activePanelId ?? null;
  }

  /**
   * 当前活动的终端 panel（键盘 base 为 terminal 时）；web 前台为 null。
   * NCS `isTargetPanelFocused` / panel-unfocused 静音读此字段：agent 只在
   * 终端上，base 为 web 时即为 null（「目标 agent 未作为活动终端」）。
   * host reconciler 在 base=web 时也会 scrub 残留的终端 activePanelId，
   * 使两字段在 rAF 滞后窗口保持一致。
   */
  activeTerminalPanelId(win: AppWindow): string | null {
    return this.records.get(win.id)?.desired?.activeTerminalPanelId ?? null;
  }

  private recordFor(win: AppWindow): WindowRecord {
    const existing = this.records.get(win.id);
    if (existing) {
      existing.win = win;
      return existing;
    }
    const record: WindowRecord = {
      desired: null,
      dirty: false,
      effective: null,
      lastError: null,
      lastSuccessfulNativeApplySequence: 0,
      lastSuccessfulRendererSequence: null,
      readyPanelIds: new Set<string>(),
      win,
      windowFocused: win.isFocused(),
    };
    this.records.set(win.id, record);
    return record;
  }

  private rejectedResult(
    record: WindowRecord,
    status: "conflict" | "stale",
    error: string
  ): TerminalFocusApplyResult {
    return {
      effective: record.effective,
      error,
      nativeStatus: null,
      rendererSequence: record.desired?.rendererSequence ?? null,
      shouldAck: false,
      status,
      webContentsFocused: false,
    };
  }

  private reconcile(
    record: WindowRecord,
    reason: TerminalHostReason
  ): TerminalFocusApplyResult {
    const desired = record.desired;
    if (!desired) {
      record.lastError = this.addon ? null : "native-addon-unavailable";
      return unavailableResult(record, record.lastError);
    }
    if (record.win.isDestroyed()) {
      record.lastError = "destroyed-window";
      return unavailableResult(record, record.lastError);
    }

    const requestedTarget = computeEffectiveKeyboardTarget(
      desired.basePanel,
      desired.webRequestCount
    );
    const requestedTerminal =
      requestedTarget.kind === "terminal"
        ? desired.terminals.find(
            (entry) => entry.panelId === requestedTarget.panelId
          )
        : undefined;
    const terminalEligible =
      requestedTarget.kind === "terminal" &&
      record.windowFocused &&
      record.readyPanelIds.has(requestedTarget.panelId) &&
      requestedTerminal?.visible === true &&
      requestedTerminal.frame !== null &&
      // 原生聚焦开关关闭（composer 接管）的终端不具备键盘资格。
      !desired.focusDisabledPanelIds.includes(requestedTarget.panelId);
    const rawKeyboardTarget: TerminalKeyboardFocusTarget = terminalEligible
      ? requestedTarget
      : { kind: "web" };
    const keyboardTarget: TerminalKeyboardFocusTarget =
      rawKeyboardTarget.kind === "terminal"
        ? {
            kind: "terminal",
            panelId: toNativePanelKey(record.win, rawKeyboardTarget.panelId),
          }
        : rawKeyboardTarget;
    const focusDisabledPanelIds = desired.focusDisabledPanelIds.map((panelId) =>
      toNativePanelKey(record.win, panelId)
    );
    const nativeApplySequence = this.nextNativeApplySequence++;
    const candidate: TerminalNativeWindowState = {
      focusDisabledPanelIds,
      keyboardTarget,
      nativeApplySequence,
      reason,
      rendererSequence: desired.rendererSequence,
      terminals: desired.terminals.map((entry) => ({
        ...entry,
        focused:
          rawKeyboardTarget.kind === "terminal" &&
          entry.panelId === rawKeyboardTarget.panelId,
        panelId: toNativePanelKey(record.win, entry.panelId),
        visible: entry.visible && entry.frame !== null,
      })),
      webOverlayRects: desired.webOverlayRects,
      windowFocused: record.windowFocused,
    };

    if (!this.addon) {
      record.dirty = true;
      record.lastError = "native-addon-unavailable";
      return unavailableResult(record, record.lastError);
    }

    const previousOwner = record.effective?.keyboardTarget ?? null;
    let nativeResult: TerminalNativeApplyResult;
    try {
      nativeResult = this.addon.applyTerminalWindowState(
        record.win.getNativeWindowHandle(),
        candidate
      );
    } catch (error) {
      nativeResult = {
        status: "error",
        error: error instanceof Error ? error.message : String(error),
      };
    }

    const rendererWasSuccessful =
      record.lastSuccessfulRendererSequence === desired.rendererSequence;
    const nativeSucceeded =
      nativeResult.status === "applied" ||
      (nativeResult.status === "unchanged" && rendererWasSuccessful);
    if (nativeSucceeded) {
      record.effective = candidate;
      record.dirty = false;
      record.lastError = null;
      if (nativeResult.status === "applied") {
        record.lastSuccessfulNativeApplySequence = nativeApplySequence;
        record.lastSuccessfulRendererSequence = desired.rendererSequence;
      }
    } else {
      record.dirty = true;
      if (nativeResult.status === "error") {
        record.lastError = nativeResult.error;
      } else if (nativeResult.status === "stale") {
        record.lastError = "native-stale";
      } else {
        record.lastError = "native-unchanged-before-success";
      }
    }

    const shouldFocusWeb =
      keyboardTarget.kind === "web" &&
      record.windowFocused &&
      !record.win.webContents.isDestroyed() &&
      (previousOwner?.kind !== "web" ||
        reason === "window-focus" ||
        !nativeSucceeded);
    if (shouldFocusWeb) {
      record.win.webContents.focus();
    }

    if (!nativeSucceeded) {
      return {
        effective: record.effective,
        error: record.lastError,
        nativeStatus: nativeResult.status,
        rendererSequence: desired.rendererSequence,
        shouldAck: false,
        status: nativeResult.status === "error" ? "error" : nativeResult.status,
        webContentsFocused: shouldFocusWeb,
      };
    }
    return {
      effective: candidate,
      error: null,
      nativeStatus: nativeResult.status,
      rendererSequence: desired.rendererSequence,
      shouldAck: true,
      status: nativeResult.status === "applied" ? "applied" : "unchanged",
      webContentsFocused: shouldFocusWeb,
    };
  }
}

export const terminalFocusCoordinator = new TerminalFocusCoordinator();
