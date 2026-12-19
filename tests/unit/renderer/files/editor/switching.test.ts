import { json } from "@codemirror/lang-json";
import { rust } from "@codemirror/lang-rust";
import {
  codeFolding,
  foldEffect,
  syntaxHighlighting,
} from "@codemirror/language";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { classHighlighter } from "@lezer/highlight";
import { createGitGutterExtension } from "@plugins/builtin/files/renderer/editor/git-gutter.ts";
import { createMinimapExtension } from "@plugins/builtin/files/renderer/editor/minimap.ts";
import {
  applyEditorSnapshot,
  restoreFileEditorScroll,
} from "@plugins/builtin/files/renderer/editor/view-scroll.ts";
import {
  installFilesHangBreadcrumbSink,
  startFilesPhase,
} from "@plugins/builtin/files/renderer/hang-breadcrumb.ts";
import type { RendererHangBreadcrumb } from "@shared/contracts/diagnostics/hang-breadcrumb.ts";
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** The jsdom canvas has no layout. Give the real minimap a measurable area
 * and record each canvas paint, including the font color resolved by CSS. */
function recordPaint(view: EditorView) {
  const canvas = view.dom.querySelector<HTMLCanvasElement>(
    ".cm-minimap-gutter canvas"
  )!;
  const context = canvas.getContext("2d")!;
  vi.spyOn(canvas, "getContext").mockReturnValue(context);
  const painted: { color: string; text: string }[] = [];
  context.clearRect = () => {
    painted.length = 0;
  };
  context.fillText = (text) => {
    painted.push({ color: String(context.fillStyle), text });
  };
  Object.defineProperty(view.dom, "clientWidth", { value: 720 });
  vi.spyOn(view.dom, "getBoundingClientRect").mockReturnValue(
    new DOMRect(0, 0, 720, 80)
  );
  const styles = document.createElement("style");
  styles.textContent = `
    .cm-line.cm-content > span { line-height: 20px; color: black; }
    .cm-line.cm-content > .tok-keyword, .cm-line.cm-content > .tok-number { color: teal; }
  `;
  view.dom.append(styles);
  vi.spyOn(performance, "now").mockReturnValue(10);
  return painted;
}

describe("source switching", () => {
  it("leaves a newer caret intact and completes the scroll measurement without re-entering CodeMirror", async () => {
    const errors: unknown[] = [];
    const view = new EditorView({
      parent: document.body,
      doc: "one\ntwo\nthree",
      extensions: EditorView.exceptionSink.of((error) => errors.push(error)),
    });
    try {
      restoreFileEditorScroll(view, { top: 50, left: 10 });
      applyEditorSnapshot(
        view,
        { selection: { anchor: 4, head: 7 } },
        { top: 0, left: 0 }
      );
      expect(view.state.selection.main.to).toBe(7);
      view.dispatch({ selection: { anchor: 1 } });
      const measured = Promise.withResolvers<void>();
      view.requestMeasure({
        read: () => undefined,
        write: () => measured.resolve(),
      });
      await measured.promise;
      expect(view.state.selection.main.head).toBe(1);
      expect(errors).toEqual([]);
    } finally {
      view.destroy();
    }
  });

  it("renders edits without scheduling an independent whole-document Rust parse for the minimap", () => {
    vi.useFakeTimers({
      toFake: ["requestAnimationFrame", "cancelAnimationFrame"],
    });
    const mode = rust();
    const parse = vi.spyOn(mode.language.parser, "parse");
    const view = new EditorView({
      parent: document.body,
      state: EditorState.create({
        doc: "fn example() {}\n".repeat(500),
        extensions: [
          mode,
          syntaxHighlighting(classHighlighter),
          EditorView.lineWrapping,
          createGitGutterExtension(),
          createMinimapExtension(),
        ],
      }),
    });
    try {
      const painted = recordPaint(view);
      view.dispatch({ changes: { from: 3, to: 10, insert: "updated" } });
      expect(painted[0]?.text).toBe("fn updated() {}");
      const plain = painted[0]?.color;
      view.dispatch({ changes: { from: 3, to: 10, insert: "latest" } });
      vi.advanceTimersToNextFrame();
      expect(painted[0]?.text).toBe("fn");
      expect(painted[0]?.color).not.toBe(plain);
      expect(painted.map((span) => span.text)).toContain("latest");
      expect(painted.map((span) => span.text)).not.toContain("updated");
      expect(parse).not.toHaveBeenCalled();
    } finally {
      view.destroy();
    }
  });

  it("paints the fold placeholder and the colored suffix after a large multi-line fold", () => {
    vi.useFakeTimers({
      toFake: ["requestAnimationFrame", "cancelAnimationFrame"],
    });
    const view = new EditorView({
      parent: document.body,
      doc: `[[\n${"1,\n".repeat(500)}0\n],42]`,
      extensions: [
        json(),
        codeFolding(),
        syntaxHighlighting(classHighlighter),
        createGitGutterExtension(),
        createMinimapExtension(),
      ],
    });
    try {
      const painted = recordPaint(view);
      const to = view.state.doc.line(view.state.doc.lines).from;
      view.dispatch({ effects: foldEffect.of({ from: 2, to }) });
      vi.advanceTimersToNextFrame();
      expect(painted.map((span) => span.text).join("")).toBe("[[…],42]");
      const number = painted.find((span) => span.text === "42");
      expect(number).toBeDefined();
      expect(number?.color).not.toBe(painted[0]?.color);
    } finally {
      view.destroy();
    }
  });

  it("records an unfinished phase immediately and bounds bursts without losing the next phase", () => {
    const events: RendererHangBreadcrumb[] = [];
    const uninstall = installFilesHangBreadcrumbSink((event) =>
      events.push(event)
    );
    const clock = vi.spyOn(performance, "now").mockReturnValue(10);
    try {
      const done = startFilesPhase("editor-mount", {
        mode: "source",
        path: "src/lib.rs",
      });
      expect(events).toEqual([
        {
          kind: "mark",
          detail: "files:editor-mount",
          phase: "start",
          mode: "source",
          path: "src/lib.rs",
        },
      ]);
      clock.mockReturnValue(62);
      done();
      expect(events[1]).toMatchObject({ elapsedMs: 52, phase: "end" });
      for (let i = 0; i < 100; i++) startFilesPhase("editor-mount")();
      startFilesPhase("tree-refresh")();
      clock.mockReturnValue(1200);
      startFilesPhase("editor-mount")();
      expect(events.map((event) => event.detail)).toEqual([
        "files:editor-mount",
        "files:editor-mount",
        "files:tree-refresh",
        "files:tree-refresh",
        "files:editor-mount",
        "files:editor-mount",
      ]);
    } finally {
      uninstall();
    }
  });
});
