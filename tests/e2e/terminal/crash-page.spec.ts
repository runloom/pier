import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron, expect, test } from "@playwright/test";
import {
  closeTestApp,
  fakeAgentEnv,
  OUT_MAIN,
} from "../agents/subagent-harness.ts";

test.skip(process.platform !== "darwin", "native terminal is macOS-only");

function processAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ESRCH") return false;
    throw error;
  }
}

test("an exited shell is replaced on recovery and closing the static page also closes its PTY", async () => {
  test.setTimeout(40_000);
  const root = mkdtempSync(join(tmpdir(), "pier-crash-page-"));
  const profile = join(root, "profile");
  const app = await electron.launch({
    args: [OUT_MAIN, `--user-data-dir=${profile}`],
    env: {
      ...fakeAgentEnv(profile, root),
      HOME: root,
      ELECTRON_RENDERER_URL: "",
      PIER_TEST_DISABLE_QUIT_CONFIRMATION: "1",
    },
  });
  try {
    const first = await app.firstWindow();
    await expect(first.locator(".terminal-anchor")).toBeVisible({
      timeout: 15_000,
    });
    await expect(first.getByTestId("terminal-placeholder")).toHaveCount(0);
    const panelId = await first
      .locator('[data-panel-tab-id^="terminal-"]')
      .first()
      .getAttribute("data-panel-tab-id");
    if (!panelId) throw new Error("missing initial shell");
    const before = join(root, "before");
    const after = join(root, "after");
    const exit = join(root, "exit");
    const sent = await first.evaluate(
      (command) => window.pier.terminal.sendText(command),
      {
        panelId,
        text: `echo $$ > '${before}'; while [[ ! -e '${exit}' ]]; do sleep 0.05; done; exit`,
        submit: true,
      }
    );
    expect(sent.ok).toBe(true);
    await expect.poll(() => existsSync(before)).toBe(true);
    const oldPid = Number(readFileSync(before, "utf8"));
    expect(oldPid).toBeGreaterThan(1);
    const id = await app.evaluate(
      ({ webContents }) =>
        webContents
          .getAllWebContents()
          .find((wc) => wc.getURL().startsWith("file:"))?.id
    );
    if (!id) throw new Error("app document unavailable");
    const crash = async () => {
      await app.evaluate(
        ({ webContents }, wcId) =>
          webContents.fromId(wcId)?.forcefullyCrashRenderer(),
        id
      );
      await expect
        .poll(() =>
          app.evaluate(({ webContents }, wcId) => {
            const wc = webContents.fromId(wcId);
            return (
              wc?.getURL().startsWith("data:text/html") &&
              !wc.isLoadingMainFrame()
            );
          }, id)
        )
        .toBe(true);
    };
    // The original Playwright Page is permanently marked as crashed.
    const click = async (action: "reload" | "close") => {
      await app.evaluate(
        ({ webContents }, { wcId, action }) =>
          webContents
            .fromId(wcId)
            ?.executeJavaScript(
              `document.querySelector('a[href="pier-recovery://${action}/"]').click()`
            ),
        { wcId: id, action }
      );
    };
    await crash();
    writeFileSync(exit, "exit");
    await expect.poll(() => processAlive(oldPid)).toBe(false);
    await click("reload");
    await expect
      .poll(
        () =>
          app.evaluate(({ webContents }, wcId) => {
            const wc = webContents.fromId(wcId);
            if (!wc?.getURL().startsWith("file:") || wc.isLoadingMainFrame())
              return false;
            return wc.executeJavaScript(
              `!!document.querySelector('.terminal-anchor') && !document.querySelector('[data-testid="terminal-placeholder"]')`
            );
          }, id),
        { timeout: 10_000 }
      )
      .toBe(true);
    expect(
      await app.evaluate(
        ({ webContents }, { wcId, command }) =>
          webContents
            .fromId(wcId)
            ?.executeJavaScript(
              `window.pier.terminal.sendText(${JSON.stringify(command)})`
            ),
        {
          wcId: id,
          command: { panelId, text: `echo $$ > '${after}'`, submit: true },
        }
      )
    ).toMatchObject({ ok: true });
    await expect.poll(() => existsSync(after)).toBe(true);
    const newPid = Number(readFileSync(after, "utf8"));
    expect(newPid).toBeGreaterThan(1);
    expect(newPid).not.toBe(oldPid);
    await crash();
    await click("close");
    await expect
      .poll(
        () =>
          app.evaluate(
            ({ webContents }, wcId) => !webContents.fromId(wcId),
            id
          ),
        { timeout: 5000 }
      )
      .toBe(true);
    await expect.poll(() => processAlive(newPid)).toBe(false);
  } finally {
    try {
      await closeTestApp(app);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }
});
