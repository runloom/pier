import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import {
  type ElectronApplication,
  expect,
  type Locator,
  type Page,
  test,
} from "@playwright/test";
import type { Menu, PopupOptions } from "electron";
import { runPierCliJson, waitForPierCli } from "../agents/subagent-harness.ts";
import {
  type AppContext,
  closeApp,
  launchApp,
  setWindowSize,
} from "../support/app-harness.ts";
import { killAndWait, removeDirectory } from "../terminal/e2e-harness.ts";

test.skip(process.platform !== "darwin", "Requires the macOS native terminal");

let context: AppContext | undefined;
let workspace: string | undefined;

// Playwright gives teardown its own timeout even if the renderer stopped responding.
test.afterEach(async () => {
  try {
    if (!context) return;
    const closed = await Promise.race([
      closeApp(context).then(
        () => true,
        () => false
      ),
      delay(3000, false, { ref: false }),
    ]);
    if (!closed) {
      await killAndWait(context.app.process());
      removeDirectory(context.userDataDir);
    }
  } finally {
    if (workspace) removeDirectory(workspace);
    context = undefined;
    workspace = undefined;
  }
});

async function openTreeSearch(win: Page) {
  // The Files toolbar searches the document. Bind the separate tree command in Settings.
  const chord = "Control+Shift+KeyJ";
  await win.keyboard.press("Meta+Comma");
  await win.getByTestId("settings-nav-keybindings").click();
  await win.getByTestId("keybindings-search").fill("pier.files.treeSearch");
  const row = win.getByTestId("keybinding-row-pier.files.treeSearch");
  await row.locator('[data-slot="shortcut-input-trigger"]').click();
  await expect(row.getByTestId("shortcut-input")).toHaveAttribute(
    "data-recording",
    "true"
  );
  await win.keyboard.press(chord);
  await expect(row.getByTestId("shortcut-input-key").first()).toBeVisible();
  await win.keyboard.press("Escape");
  await expect(win.getByTestId("settings-nav-keybindings")).toHaveCount(0);
  await win.keyboard.press(chord);
  return win.getByTestId("files-tree-search-bar");
}

async function openAndDismissMenu(
  app: ElectronApplication,
  row: Locator,
  scroller: Locator,
  input: Locator
) {
  await expect(row).toBeInViewport({ ratio: 1 });
  await expect(
    scroller.locator("[data-file-tree-virtualized-list]")
  ).not.toHaveAttribute("data-is-scrolling");
  await expect(input).toBeFocused();
  const top = await scroller.evaluate((element) => element.scrollTop);
  expect(top).toBeGreaterThan(0);

  // Observe Electron's actual popup events and dismiss without choosing an action.
  const popup = await app.evaluateHandle(({ Menu: NativeMenu }) => {
    const original = NativeMenu.prototype.popup;
    let menu: Menu | undefined;
    let phase = "waiting";
    NativeMenu.prototype.popup = function (this: Menu, options?: PopupOptions) {
      menu = this;
      this.once("menu-will-show", () => {
        phase = "shown";
      });
      this.once("menu-will-close", () => {
        phase = "closed";
      });
      original.call(this, options);
    };
    return {
      dismiss() {
        NativeMenu.prototype.popup = original;
        menu?.closePopup();
      },
      get phase() {
        return phase;
      },
    };
  });
  try {
    await row.click({ button: "right" });
    await expect.poll(() => popup.evaluate((menu) => menu.phase)).toBe("shown");
    expect(await scroller.evaluate((element) => element.scrollTop)).toBe(top);
  } finally {
    await popup.evaluate((observer) => observer.dismiss());
  }
  await expect.poll(() => popup.evaluate((menu) => menu.phase)).toBe("closed");
  await popup.dispose();
  await expect(scroller).toHaveJSProperty("scrollTop", top);
  await expect(row).toHaveAttribute("data-item-selected");
  await expect(input).toBeFocused();
}

async function openLongTree() {
  workspace = realpathSync(mkdtempSync(join(tmpdir(), "pier-tree-menu-")));
  writeFileSync(join(workspace, "anchor.txt"), "original document\n");
  for (const folder of ["alpha", "bravo"]) {
    mkdirSync(join(workspace, folder));
  }
  for (let i = 0; i < 100; i += 1) {
    const name = `hit-${String(i).padStart(2, "0")}.txt`;
    writeFileSync(join(workspace, i < 50 ? "alpha" : "bravo", name), name);
  }

  context = await launchApp();
  const { app, userDataDir, win } = context;
  win.setDefaultTimeout(8000);
  await setWindowSize(app, win, 1200, 800);
  await waitForPierCli(userDataDir);
  const { panelId } = await runPierCliJson<{ panelId: string }>(userDataDir, [
    "terminal",
    "open",
    "--cwd",
    workspace,
  ]);
  const terminal = win.locator(`[data-panel-tab-id="${panelId}"]`);
  await terminal.click();
  await win
    .getByTestId("files-project-status-trigger")
    .filter({ hasText: basename(workspace) })
    .click();
  const group = win.locator('[data-slot="pier.files.groupView"]');
  const tree = group.locator('file-tree-container[data-slot="pier-file-tree"]');
  const item = (name: string) =>
    tree.getByRole("treeitem", { exact: true, name });
  await item("anchor.txt").click();
  const fileTab = win.locator(
    '[data-panel-tab-id]:has([data-panel-tab-icon="pier.file:anchor.txt"])'
  );
  const editor = win
    .getByTestId("files-code-mirror-editor")
    .locator(".cm-content");
  await expect(editor).toContainText("original document");

  // Expand the lower folder first so both are reachable without scrolling.
  const folder = item("bravo");
  await folder.click();
  await expect(item("hit-50.txt")).toBeVisible();
  await item("alpha").click();
  await expect(item("hit-00.txt")).toBeVisible();
  const scroller = tree.locator('[data-file-tree-virtualized-scroll="true"]');
  return {
    app,
    editor,
    fileTab,
    folder,
    group,
    item,
    root: workspace,
    scroller,
    terminal,
    tree,
    win,
  };
}

async function scrollToMiddle(win: Page, scroller: Locator) {
  const delta = await scroller.evaluate(
    (el) => (el.scrollHeight - el.clientHeight) / 2 - el.scrollTop
  );
  await scroller.hover();
  await win.mouse.wheel(0, delta);
}

test("Files stays interactive after a native tree menu, hiding the tab and narrowing search", async () => {
  test.setTimeout(45_000);
  const {
    app,
    editor,
    fileTab,
    folder,
    group,
    item,
    scroller,
    terminal,
    tree,
    win,
  } = await openLongTree();
  const bar = await openTreeSearch(win);
  const input = bar.getByRole("textbox");
  await input.fill("hit-");
  await expect(bar.getByText("100", { exact: true })).toBeVisible();
  await scrollToMiddle(win, scroller);
  await openAndDismissMenu(app, folder, scroller, input);

  // Hide the scrolled tree before another wheel event can release a stale menu pin.
  await terminal.click();
  await expect(group).toHaveCSS("display", "none");
  await fileTab.click();
  await expect(editor).toBeVisible();
  await expect(input).toHaveValue("hit-");
  await expect(folder).toHaveAttribute("aria-selected", "true");
  await expect(folder).toBeInViewport();

  await input.click();
  await input.press("End");
  await scroller.hover();
  await win.mouse.wheel(0, await scroller.evaluate((el) => el.clientHeight));
  const sticky = tree.locator('[data-file-tree-sticky-path="bravo/"]');
  await expect(sticky).toHaveAttribute("data-item-selected");
  await openAndDismissMenu(app, sticky, scroller, input);

  // Type without re-focusing the field. The shorter list must discard the old offset.
  await win.keyboard.type("90");
  await win.keyboard.press("Backspace");
  await win.keyboard.type("9");
  await expect(input).toHaveValue("hit-99");
  await expect(bar.getByText("1", { exact: true })).toBeVisible();
  await expect(tree.locator('[data-item-type="file"]')).toHaveCount(1);
  await expect(scroller).toHaveJSProperty("scrollTop", 0);
  await expect(item("hit-99.txt")).toBeInViewport();
  await win.keyboard.press("Enter");
  await expect(editor).toContainText("hit-99.txt");
  await win.screenshot({
    path: test.info().outputPath("tree-menu-recovery.png"),
  });
});

// A row in overscan can be mounted outside the scroller or behind a sticky header.
async function expectSelectedRowInView(row: Locator) {
  await expect(row).toHaveAttribute("data-item-selected");
  await expect(row).toBeInViewport({ ratio: 1 });
  await expect
    .poll(() =>
      row.evaluate(async (target) => {
        const scroller = target.closest("[data-file-tree-virtualized-scroll]");
        if (!scroller) throw new Error("Missing tree scroller");
        const top = scroller.scrollTop;
        for (let frame = 0; frame < 3; frame++) {
          const { promise, resolve } = Promise.withResolvers<number>();
          requestAnimationFrame(resolve);
          await promise;
          const viewport = scroller.getBoundingClientRect();
          const rect = target.getBoundingClientRect();
          if (
            !target.isConnected ||
            scroller.scrollTop !== top ||
            rect.top < viewport.top ||
            rect.bottom > viewport.bottom
          )
            return false;
          for (const header of scroller.querySelectorAll(
            "[data-file-tree-sticky-row]"
          )) {
            const bounds = header.getBoundingClientRect();
            if (bounds.bottom > rect.top && bounds.top < rect.bottom)
              return false;
          }
        }
        return true;
      })
    )
    .toBe(true);
}

test("an inline folder rename keeps the caret while virtualized and the selected result stays visible", async () => {
  test.setTimeout(45_000);
  const { folder, root, scroller, tree, win } = await openLongTree();
  await scrollToMiddle(win, scroller);
  await expect(folder).toBeInViewport({ ratio: 1 });
  await folder.press("F2");
  const input = tree.locator("[data-item-rename-input]");
  await expect(input).toBeFocused();
  await win.keyboard.type("chrlie");
  await expect(input).toHaveValue("chrlie");
  for (let i = 0; i < 4; i++) await win.keyboard.press("ArrowLeft");
  const originalTop = await scroller.evaluate((el) => el.scrollTop);
  const distance = await scroller.evaluate((el) => el.scrollHeight);
  await scroller.hover();
  for (const delta of [distance, -distance]) {
    await win.mouse.wheel(0, delta);
    await expect(
      tree.locator("[data-item-parked] [data-item-rename-input]")
    ).toHaveCount(1);
    await expect(input).toBeFocused();
    const away = await scroller.evaluate((el) => el.scrollTop);
    expect(Math.abs(away - originalTop)).toBeGreaterThan(
      await scroller.evaluate((el) => el.clientHeight)
    );
    await win.mouse.wheel(0, originalTop - away);
    await expect(scroller).toHaveJSProperty("scrollTop", originalTop);
    await expect(input).toBeInViewport({ ratio: 1 });
    await expect(input).toBeFocused();
    await expect(input).toHaveJSProperty("selectionStart", 2);
    await expect(input).toHaveJSProperty("selectionEnd", 2);
  }
  await win.keyboard.type("a");
  await expect(input).toHaveValue("charlie");
  await win.keyboard.press("Enter");
  await expect
    .poll(() => existsSync(join(root, "charlie", "hit-50.txt")))
    .toBe(true);
  const renamed = tree.locator(
    '[data-item-path="charlie/"]:not([data-item-parked]):not([data-file-tree-sticky-row])'
  );
  await expectSelectedRowInView(renamed);
  await win.screenshot({
    path: test.info().outputPath("tree-rename-return.png"),
  });
});
