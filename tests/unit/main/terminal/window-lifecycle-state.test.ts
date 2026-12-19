import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const WINDOW_MANAGER_SOURCE = readFileSync(
  join(process.cwd(), "src/main/windows/manager.ts"),
  "utf8"
);

const IMPORTS_COORDINATOR_RE =
  /import \{ terminalFocusCoordinator \} from "\.\.\/ipc\/terminal\/focus-coordinator\.ts";/;
const CLOSE_PATH_CLEARS_TERMINAL_STATE_RE =
  /window\.host\.on\("close",[\s\S]*?terminalFocusCoordinator\.clearWindow\(electronWindowId\);[\s\S]*?detachWindow/;
const CLOSED_PATH_CLEARS_TERMINAL_STATE_RE =
  /window\.host\.on\("closed", \(\) => \{[\s\S]*?terminalFocusCoordinator\.clearWindow\(electronWindowId\);/;

describe("terminal window lifecycle state cleanup", () => {
  it("clears main-side terminal routing state when the window closes", () => {
    expect(WINDOW_MANAGER_SOURCE).toMatch(IMPORTS_COORDINATOR_RE);
    expect(WINDOW_MANAGER_SOURCE).toMatch(CLOSE_PATH_CLEARS_TERMINAL_STATE_RE);
    expect(WINDOW_MANAGER_SOURCE).toMatch(CLOSED_PATH_CLEARS_TERMINAL_STATE_RE);
  });
});
