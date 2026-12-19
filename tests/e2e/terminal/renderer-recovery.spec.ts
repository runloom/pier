import { existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import {
  type ElectronApplication,
  _electron as electron,
  expect,
  type Page,
  test,
} from "@playwright/test";
import type { TerminalDebugSnapshot } from "../../../src/shared/contracts/terminal/debug.ts";
import {
  bootstrapParentAgent,
  closeTestApp,
  fakeAgentEnv,
  installFakeAgent,
  OUT_MAIN,
  runPierCliJson,
  type StartOk,
  screenContainsMarker,
  startChild,
  waitForPierCli,
} from "../agents/subagent-harness.ts";

test.skip(process.platform !== "darwin", "native terminal is macOS-only");

interface Shell {
  id: string;
  name: string;
  pid: string;
}

interface Workspace {
  app: ElectronApplication;
  contentsId: number;
  hostId: number;
  profile: string;
  root: string;
  windowId: string;
}

async function workspaceFor(
  app: ElectronApplication,
  page: Page,
  root: string,
  profile: string
): Promise<Workspace> {
  await expect(page.locator('[data-workspace-ready="true"]')).toBeVisible({
    timeout: 15_000,
  });
  const context = await page.evaluate(() => window.pier.window.getContext());
  const hostId = Number(context.electronWindowId);
  const contentsId = await app.evaluate(
    ({ app: electronApp, BaseWindow, WebContentsView }, id) => {
      const host = BaseWindow.getAllWindows().find((win) => win.id === id);
      const view = host?.contentView.children.find(
        (child) => child instanceof WebContentsView
      );
      if (!(host && view)) throw new Error("missing workspace view");
      electronApp.focus({ steal: true });
      host.focus();
      return view.webContents.id;
    },
    hostId
  );
  return { app, contentsId, hostId, profile, root, windowId: context.windowId };
}

async function withWorkspace(
  run: (workspace: Workspace, page: Page, initial: string) => Promise<void>
) {
  test.setTimeout(75_000);
  const root = installFakeAgent();
  const profile = join(root, "profile");
  try {
    const app = await electron.launch({
      args: [OUT_MAIN, `--user-data-dir=${profile}`],
      cwd: root,
      env: {
        ...fakeAgentEnv(profile, root),
        HOME: root,
        ELECTRON_RENDERER_URL: "",
        PIER_TEST_DISABLE_QUIT_CONFIRMATION: "1",
      },
    });
    try {
      const page = await app.firstWindow();
      const workspace = await workspaceFor(app, page, root, profile);
      const terminal = page.locator('[data-panel-tab-id^="terminal-"]');
      await expect(terminal).toBeVisible();
      const id = await terminal.getAttribute("data-panel-tab-id");
      if (!id) throw new Error("terminal id missing");
      await waitForPierCli(profile);
      await run(workspace, page, id);
    } finally {
      await closeTestApp(app);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

// Playwright permanently marks a crashed Page as unusable. Keep using the
// owning WebContents, including for input after the process swap.
function evaluateIn<T>(win: Workspace, script: string): Promise<T> {
  return win.app.evaluate(
    ({ webContents }, { id, code }) => {
      const wc = webContents.fromId(id);
      if (!wc) throw new Error("workspace was closed");
      return wc.executeJavaScript(code);
    },
    { id: win.contentsId, code: script }
  );
}

function terminalIds(win: Workspace) {
  return evaluateIn<string[]>(
    win,
    `Array.from(document.querySelectorAll('[data-panel-tab-id^="terminal-"]'), el => el.dataset.panelTabId).sort()`
  );
}

async function openTerminal(win: Workspace, splitFrom?: string) {
  const result = await runPierCliJson<{ panelId: string; windowId: string }>(
    win.profile,
    [
      "terminal",
      "open",
      "--cwd",
      win.root,
      "--window",
      win.windowId,
      ...(splitFrom
        ? ["--split", "right", "--reference-panel", splitFrom]
        : []),
    ]
  );
  expect(result.windowId).toBe(win.windowId);
  return result.panelId;
}

async function clickTab(win: Workspace, id: string, close = false) {
  const selector = `[data-panel-tab-id="${id}"] ${close ? "button.dv-default-tab-action" : ".dv-default-tab-content"}`;
  await win.app.evaluate(
    async ({ webContents }, target) => {
      const wc = webContents.fromId(target.id);
      if (!wc) throw new Error("workspace was closed");
      const point = (await wc.executeJavaScript(`(() => {
      const rect = document.querySelector(${JSON.stringify(target.selector)})?.getBoundingClientRect();
      if (!rect?.width || !rect.height) throw new Error('tab control not visible');
      return { x: Math.floor(rect.x + rect.width / 2), y: Math.floor(rect.y + rect.height / 2) };
    })()`)) as { x: number; y: number };
      wc.sendInputEvent({ type: "mouseMove", ...point });
      for (const type of ["mouseDown", "mouseUp"] as const) {
        wc.sendInputEvent({ type, ...point, button: "left", clickCount: 1 });
      }
    },
    { id: win.contentsId, selector }
  );
}

async function expectKeyboardOwner(win: Workspace, id: string) {
  await expect
    .poll(
      async () => {
        const { native, renderer } = await evaluateIn<TerminalDebugSnapshot>(
          win,
          "window.pier.terminal.debugSnapshot()"
        );
        const surface = native.surfaces.find((entry) => entry.panelId === id);
        const lifecycle = renderer?.panels.find(
          (entry) => entry.panelId === id
        )?.terminalLifecycle;
        return {
          active: renderer?.activePanelId,
          target: native.window.keyboardFocusTarget,
          responders: native.surfaces
            .filter(
              (entry) => entry.isFirstResponder && entry.hostKeyboardActive
            )
            .map((entry) => entry.panelId),
          host: surface?.browserWindowId,
          routed: surface?.hasRouterTarget,
          visible: surface?.surfaceVisible,
          covered: surface?.presentationCovered,
          phase: lifecycle?.phase,
          committed:
            lifecycle?.nativeTerminalReady &&
            lifecycle.presentationId === surface?.presentationId,
        };
      },
      { timeout: 10_000 }
    )
    .toEqual({
      active: id,
      target: { kind: "terminal", panelId: id },
      responders: [id],
      host: win.hostId,
      routed: true,
      visible: true,
      covered: false,
      phase: "ready",
      committed: true,
    });
}

async function sendLine(win: Workspace, panelId: string, text: string) {
  const args = JSON.stringify({ panelId, text, submit: true });
  const result = await evaluateIn(
    win,
    `window.pier.terminal.sendText(${args})`
  );
  expect(result).toMatchObject({ ok: true });
}

function readMarker(path: string) {
  return existsSync(path) ? readFileSync(path, "utf8").trim() : "";
}

async function seedShell(
  win: Workspace,
  id: string,
  name: string
): Promise<Shell> {
  await expectKeyboardOwner(win, id);
  const before = join(win.root, `${name}-before`);
  await sendLine(win, id, `pier_probe=${name}; echo $$ > '${before}'`);
  await expect.poll(() => readMarker(before)).toMatch(/^\d+$/u);
  return { id, name, pid: readMarker(before) };
}

async function checkShell(win: Workspace, shell: Shell, step: string) {
  await expectKeyboardOwner(win, shell.id);
  const path = join(win.root, `${shell.name}-${step}`);
  await sendLine(win, shell.id, `echo $$-$pier_probe > '${path}'`);
  await expect.poll(() => readMarker(path)).toBe(`${shell.pid}-${shell.name}`);
}

function expectRecoveryDiagnostics(win: Workspace) {
  const dir = join(win.profile, "diagnostics");
  const lines = readdirSync(dir)
    .filter((name) => name.endsWith(".jsonl"))
    .flatMap((name) => readFileSync(join(dir, name), "utf8").trim().split("\n"))
    .map(
      (line) =>
        JSON.parse(line) as {
          msg: string;
          ctx?: {
            windowId?: number;
            incidentId?: string;
            ok?: boolean;
            forceCrashed?: boolean;
          };
        }
    );
  const stack = lines.find((line) => line.msg === "renderer-hang-stack");
  expect(stack?.ctx).toMatchObject({ ok: true, windowId: win.hostId });
  const incidentId = stack?.ctx?.incidentId;
  expect(incidentId).toBeTruthy();
  expect(
    lines.find((line) => line.msg === "renderer-hang-sample")?.ctx?.incidentId
  ).toBe(incidentId);
  expect(
    lines
      .filter((line) => line.msg === "render-process-gone")
      .map((line) => line.ctx)
  ).toEqual([
    expect.objectContaining({
      incidentId,
      forceCrashed: true,
      windowId: win.hostId,
    }),
  ]);
}

async function recover(win: Workspace, ids: string[]) {
  // A wedged document cannot run beforeunload. Wait for the actual layout
  // commit, without flushing it or injecting a replacement layout.
  const expected = ids.toSorted();
  await expect
    .poll(() =>
      evaluateIn<string[]>(
        win,
        `(async () => {
    const { recordId } = await window.pier.window.getContext();
    const layout = await window.pier.workspace.loadLayout(recordId);
    return Object.keys(layout?.panels ?? {}).sort();
  })()`
      )
    )
    .toEqual(expected);
  const previous = await win.app.evaluate(
    ({ BaseWindow, dialog, webContents }, { hostId, id }) => {
      const host = BaseWindow.getAllWindows().find(
        (entry) => entry.id === hostId
      );
      const wc = webContents.fromId(id);
      if (!(host && wc?.debugger.isAttached()))
        throw new Error("missing attached app debugger");
      host.focus();
      const original = dialog.showMessageBox;
      dialog.showMessageBox = async (
        parent: Electron.BaseWindow | Electron.MessageBoxOptions,
        options?: Electron.MessageBoxOptions
      ) => {
        if (
          !options?.signal ||
          options.type !== "warning" ||
          options.cancelId !== 0 ||
          parent !== host
        )
          throw new Error("unexpected native prompt");
        dialog.showMessageBox = original;
        // Show the real native sheet, then answer only this recovery prompt.
        const dismissal = AbortSignal.timeout(500);
        await original(host, {
          ...options,
          signal: AbortSignal.any([options.signal, dismissal]),
        });
        if (options.signal.aborted)
          throw new Error("the sheet cancelled its own probe");
        return { response: 1, checkboxChecked: false };
      };
      wc.executeJavaScript(`(function busyRenderer() {
        const until = performance.now() + 26000;
        while (performance.now() < until) { /* keep the renderer busy */ }
      })()`).catch(() => undefined);
      return { id, pid: wc.getOSProcessId() };
    },
    { hostId: win.hostId, id: win.contentsId }
  );
  await expect
    .poll(
      () =>
        win.app.evaluate(async ({ webContents }, before) => {
          const wc = webContents.fromId(before.id);
          const pid = wc?.getOSProcessId();
          if (!(wc && pid) || pid === before.pid || wc.isLoadingMainFrame())
            return false;
          return await wc.executeJavaScript(
            `Boolean(document.querySelector('[data-workspace-ready="true"] .terminal-anchor'))`
          );
        }, previous),
      { timeout: 25_000 }
    )
    .toBe(true);
  await expect.poll(() => terminalIds(win)).toEqual(expected);
  expectRecoveryDiagnostics(win);
}

async function expectSplit(win: Workspace, left: string, right: string) {
  await expect
    .poll(async () => {
      const { surfaces } = (
        await evaluateIn<TerminalDebugSnapshot>(
          win,
          "window.pier.terminal.debugSnapshot()"
        )
      ).native;
      const lhs = surfaces.find((s) => s.panelId === left && s.surfaceVisible);
      const rhs = surfaces.find((s) => s.panelId === right && s.surfaceVisible);
      return (
        lhs &&
        rhs &&
        lhs.frame.width > 0 &&
        rhs.frame.width > 0 &&
        lhs.frame.x + lhs.frame.width <= rhs.frame.x + 1
      );
    })
    .toBe(true);
}

test("a confirmed hung interface reload keeps split shells and a running agent interactive", async () => {
  await withWorkspace(async (win, _page, initial) => {
    const left = await seedShell(win, initial, "left");
    const origin = await bootstrapParentAgent(win.profile);
    const started = startChild(win.profile, origin, ["--cwd", win.root]);
    expect(started.json?.ok, JSON.stringify(started)).toBe(true);
    const agent = started.json?.data as unknown as StartOk;
    await screenContainsMarker(win.profile, origin, agent, "INITIAL_ARGV:");
    await clickTab(win, left.id);
    await expectKeyboardOwner(win, left.id);
    const right = await seedShell(
      win,
      await openTerminal(win, left.id),
      "right"
    );
    expect(right.pid).not.toBe(left.pid);
    await expectSplit(win, left.id, right.id);
    await recover(win, [left.id, right.id, origin.panelId, agent.panelId]);
    await expectSplit(win, left.id, right.id);
    await clickTab(win, left.id);
    await checkShell(win, left, "recovered");
    await clickTab(win, right.id);
    await checkShell(win, right, "recovered");
    await clickTab(win, agent.panelId);
    await expectKeyboardOwner(win, agent.panelId);
    await sendLine(win, agent.panelId, "after-reload");
    // Query the original boot/runtime/generation. Only the live fixture can
    // acknowledge a new line, even if a replacement shows old scrollback.
    await screenContainsMarker(
      win.profile,
      origin,
      agent,
      "SUBMITTED:after-reload"
    );
  });
});

async function dragToNewWindow(win: Workspace, page: Page, id: string) {
  // Playwright moves Chromium's pointer, not the OS cursor sampled on dragend.
  // Park the source away from the cursor so the real bounds check sees outside.
  await win.app.evaluate(({ BaseWindow, screen }, hostId) => {
    const host = BaseWindow.getAllWindows().find(
      (entry) => entry.id === hostId
    );
    if (!host) throw new Error("missing drag source");
    const cursor = screen.getCursorScreenPoint();
    const work = screen.getDisplayNearestPoint(cursor).workArea;
    const width = Math.min(620, Math.floor(work.width / 2) - 16);
    const x =
      cursor.x < work.x + work.width / 2 ? work.x + work.width - width : work.x;
    host.setBounds({ x, y: work.y, width, height: Math.min(600, work.height) });
  }, win.hostId);
  const tab = page.locator(`[data-panel-tab-id="${id}"]`);
  await tab.hover();
  const box = await tab.boundingBox();
  if (!box) throw new Error("missing drag source tab");
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.down();
  await page.mouse.move(x + 24, y, { steps: 6 });
  await page.mouse.move(x + 24, -40, { steps: 6 });
  const [target] = await Promise.all([
    win.app.waitForEvent("window", { timeout: 15_000 }),
    page.mouse.up(),
  ]);
  await expect(tab).toHaveCount(0);
  await expect(
    target.locator(`.dv-active-tab [data-panel-tab-id="${id}"]`)
  ).toBeVisible();
  return workspaceFor(win.app, target, win.root, win.profile);
}

test("reloading a torn-off terminal keeps its shell, tab commands and source window intact", async () => {
  await withWorkspace(async (source, page, initial) => {
    const original = await seedShell(source, initial, "source");
    const moved = await seedShell(source, await openTerminal(source), "moved");
    expect(moved.pid).not.toBe(original.pid);
    const pid = () =>
      source.app.evaluate(
        ({ webContents }, id) => webContents.fromId(id)?.getOSProcessId(),
        source.contentsId
      );
    const sourcePid = await pid();
    expect(sourcePid).toBeTruthy();
    const child = await dragToNewWindow(source, page, moved.id);
    expect(child.hostId).not.toBe(source.hostId);
    await checkShell(child, moved, "transferred");
    await recover(child, [moved.id]);
    await clickTab(child, moved.id);
    await checkShell(child, moved, "recovered");

    // Deliver Cmd+T through Chromium with no panel address. This exercises
    // the recovered window's keybinding and workspace mutation gate.
    await child.app.evaluate(async ({ webContents }, id) => {
      const wc = webContents.fromId(id);
      if (!wc) throw new Error("missing recovered child");
      for (const type of ["rawKeyDown", "keyUp"]) {
        await wc.debugger.sendCommand("Input.dispatchKeyEvent", {
          type,
          modifiers: 4,
          key: "t",
          code: "KeyT",
          windowsVirtualKeyCode: 84,
          nativeVirtualKeyCode: 17,
        });
      }
    }, child.contentsId);
    await expect.poll(() => terminalIds(child)).toHaveLength(2);
    const freshId = (await terminalIds(child)).find((id) => id !== moved.id);
    if (!freshId) throw new Error("new terminal missing");
    const fresh = await seedShell(child, freshId, "new");
    expect(fresh.pid).not.toBe(moved.pid);
    await clickTab(child, fresh.id, true);
    await expect.poll(() => terminalIds(child)).toEqual([moved.id]);
    await checkShell(child, moved, "successor");

    expect(await pid()).toBe(sourcePid);
    expect(await terminalIds(source)).toEqual([initial]);
    await source.app.evaluate(
      ({ BaseWindow }, hostId) =>
        BaseWindow.getAllWindows()
          .find((entry) => entry.id === hostId)
          ?.focus(),
      source.hostId
    );
    await clickTab(source, initial);
    await checkShell(source, original, "unaffected");
  });
});
