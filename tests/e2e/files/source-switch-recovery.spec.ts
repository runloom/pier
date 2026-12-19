import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  type ElectronApplication,
  _electron as electron,
  expect,
  type Locator,
  type Page,
  test,
} from "@playwright/test";
import {
  closeTestApp,
  fakeAgentEnv,
  OUT_MAIN,
  PROJECT_ROOT,
  runPierCliJson,
  waitForPierCli,
} from "../agents/subagent-harness.ts";
import { setWindowSize } from "../support/app-harness.ts";

test.skip(process.platform !== "darwin", "native terminal is macOS-only");

const LIB = "xtask/bootstrap/src/lib.rs";
const BODY =
  `${"A long paragraph that wraps in the source editor. ".repeat(10)}\n\n`.repeat(
    24
  );

function writeRevision(repo: string, revision: string) {
  writeFileSync(join(repo, LIB), `// bootstrap ${revision}\npub fn run() {}\n`);
  writeFileSync(
    join(repo, "docs/roadmap.md"),
    `# Roadmap ${revision}\n\n${BODY}`
  );
  writeFileSync(
    join(repo, "docs/copywriting.md"),
    `# Copywriting ${revision}\n\n${BODY}`
  );
  writeFileSync(join(repo, `docs/watch-${revision}.txt`), revision);
}

function createRepository(repo: string, env: Record<string, string>) {
  mkdirSync(join(repo, "xtask/bootstrap/src"), { recursive: true });
  mkdirSync(join(repo, "docs"));
  // Keep each level independently expandable with compact folders enabled.
  writeFileSync(join(repo, "xtask/tasks.txt"), "bootstrap\n");
  writeFileSync(join(repo, "xtask/bootstrap/notes.txt"), "run\n");
  writeFileSync(
    join(repo, "docs/colors.sql"),
    "SELECT 'minimap_stream_token' AS label, 'second_column' AS value;\n".repeat(
      720
    )
  );
  writeRevision(repo, "initial");
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: repo, env, timeout: 5000 });
  git("init", "-q", "-b", "main");
  git("add", "--", "docs", "xtask");
  git(
    "-c",
    "user.name=Pier Test",
    "-c",
    "user.email=files@pier.test",
    "commit",
    "-qm",
    "fixture"
  );
  writeFileSync(join(repo, LIB), "// bootstrap working\npub fn run() {}\n");
}

async function openMarkdown(page: Page, editor: Locator, name: string) {
  const row = page.getByTestId("files-tree").getByRole("treeitem", { name });
  await row.click();
  const tab = page.locator(
    `[data-panel-tab-id]:has([data-panel-tab-icon="pier.file:${name}"])`
  );
  await tab.dblclick();
  await expect(tab).not.toHaveAttribute("data-pier-tab-preview", "true");

  // The second Markdown file inherits the first one's source preference.
  const toSource = page.getByRole("button", {
    name: /Switch to source|切换到源码|ソースに切り替え|소스로 전환/u,
  });
  const heading =
    name === "roadmap.md" ? "Roadmap initial" : "Copywriting initial";
  await expect(toSource.or(editor.filter({ hasText: heading }))).toBeVisible();
  if (await toSource.isVisible()) await toSource.click();
  await expect(editor).toContainText(heading);
  return tab;
}

async function setWindowVisible(app: ElectronApplication, visible: boolean) {
  await app.evaluate(({ BaseWindow }, show) => {
    const [host] = BaseWindow.getAllWindows();
    if (!host) throw new Error("Missing Pier window");
    if (show) {
      host.show();
      host.focus();
    } else {
      host.hide();
    }
  }, visible);
  await expect
    .poll(() =>
      app.evaluate(({ BaseWindow }) =>
        BaseWindow.getAllWindows()[0]?.isVisible()
      )
    )
    .toBe(visible);
}

async function expectPaintedMinimap(editorHost: Locator) {
  const map = editorHost.locator(".cm-minimap-gutter canvas");
  await expect(map).toBeInViewport();
  await expect
    .poll(() =>
      map.evaluate((canvas: HTMLCanvasElement) => {
        const pixels = canvas
          .getContext("2d")
          ?.getImageData(0, 0, canvas.width, 96);
        return pixels?.data.some(
          (value, index) => index % 4 === 3 && value > 0
        );
      })
    )
    .toBe(true);
}

test("Files source stays interactive across review, terminal, disk changes and window hide/show", async () => {
  test.setTimeout(45_000);
  const root = realpathSync(mkdtempSync(join(tmpdir(), "pier-sw-")));
  const userDataDir = join(root, "profile");
  const repo = join(root, "workspace");
  let app: ElectronApplication | undefined;
  try {
    mkdirSync(userDataDir);
    const env = fakeAgentEnv(userDataDir, root);
    // An invocation from a Git hook must never direct fixture writes to its index.
    for (const key of Object.keys(env)) {
      if (key.startsWith("GIT_")) delete env[key];
    }
    Object.assign(env, {
      CODEX_HOME: join(root, "codex"),
      ELECTRON_RENDERER_URL: "",
      GIT_CONFIG_NOSYSTEM: "1",
      HOME: root,
      PIER_TEST_DISABLE_QUIT_CONFIRMATION: "1",
      XDG_CONFIG_HOME: join(root, "config"),
    });
    createRepository(repo, env);
    app = await electron.launch({
      args: [OUT_MAIN, `--user-data-dir=${userDataDir}`],
      cwd: PROJECT_ROOT,
      env,
    });
    const page = await app.firstWindow();
    page.setDefaultTimeout(8000);
    await expect(page.getByTestId("workspace-host-root")).toHaveAttribute(
      "data-workspace-ready",
      "true",
      { timeout: 15_000 }
    );
    await setWindowSize(app, page, 1400, 800);
    await page.evaluate(() =>
      window.pier.pluginSettings.set("pier.files.editor.wordWrap", true)
    );
    await waitForPierCli(userDataDir);
    const { panelId } = await runPierCliJson<{ panelId: string }>(userDataDir, [
      "terminal",
      "open",
      "--cwd",
      repo,
    ]);
    const terminal = page.locator(`[data-panel-tab-id="${panelId}"]`);
    await terminal.click();
    await page.getByTestId("files-project-status-trigger").click();
    const tree = page.getByTestId("files-tree");
    for (const name of ["docs", "xtask", "bootstrap", "src"]) {
      const folder = tree.getByRole("treeitem", { name, exact: true });
      if ((await folder.getAttribute("aria-expanded")) !== "true") {
        await folder.click();
      }
      await expect(folder).toHaveAttribute("aria-expanded", "true");
    }
    await expect(tree.getByRole("treeitem", { name: "lib.rs" })).toBeVisible();
    const host = page.getByTestId("files-code-mirror-editor");
    const editor = host.locator(".cm-content.cm-lineWrapping:visible");
    const roadmap = await openMarkdown(page, editor, "roadmap.md");
    const copy = await openMarkdown(page, editor, "copywriting.md");
    await expectPaintedMinimap(host);

    await terminal.click();
    await page.getByTestId("git-changes-status-trigger").click();
    const review = page.locator('[data-panel-tab-id^="pier.git.changes:"]');
    await page
      .locator(
        `[data-git-review-surface][aria-hidden="false"] diffs-container[data-pier-file-path="${LIB}"]`
      )
      .locator("[data-diffs-header] [data-title]")
      .click();
    const rust = page.locator(
      '[data-panel-tab-id]:has([data-panel-tab-icon="pier.file:lib.rs"])'
    );
    await expect(editor).toContainText("bootstrap working");
    await expect(rust).not.toHaveAttribute("data-pier-tab-preview", "true");
    await terminal.click();
    await expect(editor).toBeHidden();
    await roadmap.click();
    await expect(editor).toContainText("Roadmap initial");
    await copy.click();
    await expect(editor).toContainText("Copywriting initial");

    // Change open documents and directory entries while Files is behind GIT.
    for (const revision of ["one", "second", "third"]) {
      await review.click();
      writeRevision(repo, revision);
      await rust.click();
      await terminal.click();
      await roadmap.click();
      await copy.click();
    }
    await expect(editor).toContainText("Copywriting third");
    await setWindowVisible(app, false);
    writeRevision(repo, "hidden");
    writeRevision(repo, "latest");
    await setWindowVisible(app, true);

    // Verify the already-visible editor before switching could trigger a reload.
    await expect(editor).toContainText("Copywriting latest");
    await expectPaintedMinimap(host);
    await expect(
      tree.getByRole("treeitem", { name: "watch-latest.txt" })
    ).toBeVisible();
    await rust.click();
    await expect(editor).toContainText("bootstrap latest");
    await roadmap.click();
    await expect(editor).toContainText("Roadmap latest");
    await copy.click();
    await expect(editor).toContainText("Copywriting latest");
    await editor.locator(".cm-line").first().click();
    await expect(editor).toBeFocused();
    await expectPaintedMinimap(host);
    await page.screenshot({
      path: test.info().outputPath("files-after-switch.png"),
    });

    await tree.getByRole("treeitem", { name: "colors.sql" }).click();
    await expect(editor).toContainText("minimap_stream_token");
    await editor.locator(".cm-line").first().click();
    await page.keyboard.press("Home");
    await page.keyboard.type("  ");
    // Text alpha alone also accepts a completely unhighlighted minimap. Match
    // the actual string token color below the editor viewport, after an edit.
    await expect
      .poll(
        () =>
          host.evaluate((element) => {
            const canvas = element.querySelector<HTMLCanvasElement>(
              ".cm-minimap-gutter canvas"
            );
            const token = Array.from(
              element.querySelectorAll(".cm-content .cm-line span")
            ).find((span) =>
              span.textContent?.includes("minimap_stream_token")
            );
            const content = element.querySelector(".cm-content");
            if (!(canvas && token && content && canvas.height && canvas.width))
              return false;
            const color = getComputedStyle(token).color;
            if (color === getComputedStyle(content).color) return false;
            const sample = document.createElement("canvas").getContext("2d")!;
            sample.fillStyle = color;
            sample.fillRect(0, 0, 1, 1);
            const expected = sample.getImageData(0, 0, 1, 1).data;
            const region = Math.floor(canvas.height / 4);
            const pixels = canvas
              .getContext("2d")!
              .getImageData(0, 2 * region, canvas.width, region).data;
            let matches = 0;
            for (let i = 0; i < pixels.length; i += 4) {
              if (
                pixels[i + 3]! > 80 &&
                Math.abs(pixels[i]! - expected[0]!) < 8 &&
                Math.abs(pixels[i + 1]! - expected[1]!) < 8 &&
                Math.abs(pixels[i + 2]! - expected[2]!) < 8
              )
                matches += 1;
            }
            return matches > 20;
          }),
        { timeout: 6500 }
      )
      .toBe(true);
    await page.screenshot({
      path: test.info().outputPath("minimap-stream.png"),
    });
  } finally {
    try {
      if (app) await closeTestApp(app);
    } finally {
      rmSync(root, { force: true, recursive: true });
    }
  }
});
