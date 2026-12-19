import type { DockviewReadyEvent } from "dockview-react";
import { withinGroupPosition } from "@/lib/workspace/panel-insert.ts";
import {
  clearFreshTerminalPanel,
  markFreshTerminalPanel,
} from "@/stores/terminal-panel-session-hints.store.ts";

/** Reclaim the original IDs without a launch or fresh-panel hint. Never
 * overwrite a restored split, steal focus, or replay a launch command. */
export function restoreLiveTerminals(
  api: DockviewReadyEvent["api"],
  live: readonly string[] | undefined
): boolean {
  if (!live?.length) return false;
  const present = new Set(api.panels.map((panel) => panel.id));
  let changed = false;
  for (const id of live) {
    if (present.has(id)) continue;
    const group = api.activeGroup;
    api.addPanel({
      id,
      component: "terminal",
      title: "Terminal",
      ...(group
        ? { inactive: true, position: withinGroupPosition(group, "end") }
        : {}),
    });
    changed = true;
  }
  return changed;
}

/** 默认布局: 单 terminal panel. 当持久化 layout 不存在或恢复失败时使用. */
export function applyDefaultLayout(api: DockviewReadyEvent["api"]): void {
  markFreshTerminalPanel("terminal-1");
  try {
    api.addPanel({
      component: "terminal",
      id: "terminal-1",
      title: "Terminal",
    });
  } catch (err) {
    clearFreshTerminalPanel("terminal-1");
    throw err;
  }
}
