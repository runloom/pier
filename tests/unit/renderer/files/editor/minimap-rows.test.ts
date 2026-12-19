import { json } from "@codemirror/lang-json";
import {
  ensureSyntaxTree,
  StreamLanguage,
  syntaxHighlighting,
  syntaxTree,
  syntaxTreeAvailable,
} from "@codemirror/language";
import { java } from "@codemirror/legacy-modes/mode/clike";
import { shell } from "@codemirror/legacy-modes/mode/shell";
import { standardSQL } from "@codemirror/legacy-modes/mode/sql";
import { EditorState } from "@codemirror/state";
import { classHighlighter } from "@lezer/highlight";
import { MinimapRows } from "@plugins/builtin/files/renderer/editor/minimap/rows.ts";
import type { MinimapLine, MinimapWindow } from "@replit/codemirror-minimap";
import { afterEach, describe, expect, it, vi } from "vitest";

function canvas(state: EditorState, start: number, end: number): MinimapWindow {
  const lines = Array.from({ length: state.doc.lines }, (_, i): MinimapLine => {
    const { from, to } = state.doc.line(i + 1);
    return [{ folded: false, from, to }];
  });
  return {
    background: false,
    columns: 80,
    end,
    lines,
    reset: false,
    start,
    state,
    tree: syntaxTree(state),
  };
}

function paint(rows: MinimapRows, request: MinimapWindow) {
  for (let frame = 0; frame < 100; frame++) {
    if (!rows.prepare({ ...request, background: true })) return;
  }
  throw new Error("Minimap did not finish painting");
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("minimap visible rows", () => {
  it("styles only the visible numbers on either side of a folded JSON array", () => {
    let numbers = 0;
    const state = EditorState.create({
      doc: `[7,[\n${"0,\n".repeat(2000)}0\n],42]`,
      extensions: [
        json(),
        syntaxHighlighting({
          style(tags) {
            const classes = classHighlighter.style(tags);
            if (classes === "tok-number") numbers++;
            return classes;
          },
        }),
      ],
    });
    const request = canvas(state, 0, 1);
    request.tree = ensureSyntaxTree(state, state.doc.length, 1000)!;
    const closing = state.doc.line(state.doc.lines);
    request.lines = [
      [
        { folded: false, from: 0, to: 4 },
        { folded: true, from: 4, to: closing.from },
        { folded: false, from: closing.from, to: closing.to },
      ],
    ];
    const rows = new MinimapRows();
    paint(rows, request);
    expect(
      rows
        .line(0)
        .filter((span) => span.tags === "tok-number")
        .map((span) => span.text)
    ).toEqual(["7", "42"]);
    expect(numbers).toBe(2);
  });

  it("seeks past a dense JSON prefix and reuses styled rows across one-line scrolls", () => {
    const prefix = "0,".repeat(600);
    const state = EditorState.create({
      doc: `[\n${`${prefix}\n`.repeat(16)}${"42,\n".repeat(200)}9]`,
      extensions: [json(), syntaxHighlighting(classHighlighter)],
    });
    const request = canvas(state, 40, 90);
    const tree = ensureSyntaxTree(state, state.doc.length, 1000)!;
    request.tree = tree;
    const firstShortLine = state.doc.line(18).from;
    let prefixVisits = 0;
    const cursorFor = tree.cursor.bind(tree);
    vi.spyOn(tree, "cursor").mockImplementation((mode) => {
      const cursor = cursorFor(mode);
      const next = cursor.nextSibling.bind(cursor);
      cursor.nextSibling = () => {
        if (cursor.to <= firstShortLine) prefixVisits++;
        return next();
      };
      return cursor;
    });
    const style = vi.spyOn(classHighlighter, "style");
    const rows = new MinimapRows();
    rows.prepare(request);
    expect(rows.line(42)).toEqual([{ tags: "", text: "42," }]);
    expect(style).not.toHaveBeenCalled();
    paint(rows, request);
    expect(rows.line(42)[0]).toEqual({ tags: "tok-number", text: "42" });
    expect(prefixVisits).toBe(0);
    style.mockClear();
    paint(rows, { ...request, start: 41, end: 91 });
    expect(rows.line(90)[0]).toEqual({ tags: "tok-number", text: "42" });
    expect(style).not.toHaveBeenCalled();
  });

  it("yields when the frame budget expires and discards unfinished work on replacement", () => {
    let clock = 0;
    const state = EditorState.create({
      doc: `[\n${"1,\n".repeat(64)}0]`,
      extensions: [
        json(),
        syntaxHighlighting({
          style(tags) {
            clock += 2;
            return classHighlighter.style(tags);
          },
        }),
      ],
    });
    vi.spyOn(performance, "now").mockImplementation(() => clock);
    const rows = new MinimapRows();
    const request = canvas(state, 0, 48);
    expect(rows.prepare({ ...request, background: true })).toBe(true);
    expect(rows.line(45)).toEqual([{ tags: "", text: "1," }]);
    const next = state.update({
      changes: {
        from: 0,
        to: state.doc.length,
        insert: `[\n${"2,\n".repeat(64)}0]`,
      },
    }).state;
    paint(rows, canvas(next, 0, 48));
    for (const index of [1, 15, 45]) {
      expect(rows.line(index)[0]).toEqual({ tags: "tok-number", text: "2" });
    }
  });

  it.each([
    {
      mode: StreamLanguage.define(java),
      code: "public class Main { }",
      keyword: "public",
    },
    {
      mode: StreamLanguage.define(shell),
      code: 'if test -d "$HOME"; then echo hello; fi',
      keyword: "if",
    },
    {
      mode: StreamLanguage.define(standardSQL),
      code: "SELECT 1 FROM example;",
      keyword: "SELECT",
    },
  ])("colors $keyword beyond the editor viewport after an edit", ({
    mode,
    code,
    keyword,
  }) => {
    const initial = EditorState.create({
      doc: `${code}\n`.repeat(500),
      extensions: [mode, syntaxHighlighting(classHighlighter)],
    });
    const state = initial.update({ changes: { from: 0, insert: "  " } }).state;
    const request = canvas(state, 0, 256);
    const parse = vi.spyOn(mode.parser, "parse");
    expect(request.tree.length).toBeLessThan(state.doc.line(220).from);
    const rows = new MinimapRows();
    rows.prepare(request);
    paint(rows, request);
    expect(rows.line(219)[0]).toEqual({ tags: "tok-keyword", text: keyword });
    expect(parse).not.toHaveBeenCalled();
    expect(syntaxTreeAvailable(state, state.doc.line(300).from)).toBe(false);
  });

  it("colors the far side of a fold without asking the stream parser to fill the hidden gap", () => {
    const mode = StreamLanguage.define(java);
    const state = EditorState.create({
      doc: `class A {\n${"  int count = 1;\n".repeat(1000)}}\npublic class B { }`,
      extensions: [mode, syntaxHighlighting(classHighlighter)],
    });
    const last = state.doc.line(state.doc.lines);
    const closing = state.doc.line(last.number - 1);
    const open = state.doc.line(1);
    const request = canvas(state, 0, 2);
    request.lines = [
      [
        { from: open.from, to: open.to, folded: false },
        { from: open.to, to: closing.from, folded: true },
        { from: closing.from, to: closing.to, folded: false },
      ],
      [{ from: last.from, to: last.to, folded: false }],
    ];
    const start = vi.spyOn(mode.parser, "startParse");
    const rows = new MinimapRows();
    paint(rows, request);
    expect(
      rows
        .line(0)
        .map((span) => span.text)
        .join("")
    ).toBe("class A {…}");
    expect(rows.line(1)[0]).toEqual({ tags: "tok-keyword", text: "public" });
    for (const [input] of start.mock.calls) {
      expect(input.length).toBeLessThan(100);
    }
    expect(syntaxTreeAvailable(state, closing.from)).toBe(false);
  });
});
