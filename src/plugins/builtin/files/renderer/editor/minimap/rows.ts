import {
  DocInput,
  ensureSyntaxTree,
  highlightingFor,
  language,
  StreamLanguage,
  syntaxTreeAvailable,
} from "@codemirror/language";
import { type EditorState, Text } from "@codemirror/state";
import { getStyleTags } from "@lezer/highlight";
import type { MinimapWindow } from "@replit/codemirror-minimap";
import { startFilesPhase } from "../../hang-breadcrumb.ts";

const BLOCK_LINES = 16;
const FRAME_MS = 3;
type Tree = MinimapWindow["tree"];
interface Span {
  tags: string;
  text: string;
}
const fold: Span = { tags: "", text: "…" };

/** Limit both tokenization and fillText to the width of the canvas. */
function visibleLine({ state, lines, columns }: MinimapWindow, index: number) {
  const spans: Span[] = [];
  let remaining = columns;
  for (const { folded, from, to } of lines[index]!) {
    if (remaining <= 0) break;
    const span = folded
      ? fold
      : {
          tags: "",
          text: state.doc.sliceString(from, Math.min(to, from + remaining)),
        };
    spans.push(span);
    remaining -= span.text.length;
  }
  return spans;
}

interface Style {
  classes: string;
  inherited: string;
}
const plain: Style = { classes: "", inherited: "" };

/** Seek through Lezer's balanced repeat nodes. highlightTree's firstChild /
 * nextSibling loop would expand every anonymous node before the requested row.
 * The explicit stack also lets a deeply nested expression yield mid-row. */
function* highlightSpan(
  state: EditorState,
  tree: Tree,
  from: number,
  text: string,
  spans: Span[]
) {
  const to = from + text.length;
  const cursor = tree.cursor();
  const parents: Style[] = [];
  let at = from;
  let steps = 0;
  function emit(end: number, tags: string) {
    if (end > at) {
      spans.push({ tags, text: text.slice(at - from, end - from) });
      at = end;
    }
  }
  while (at < to && at < tree.length) {
    if (++steps % 64 === 0) yield;
    const parent = parents.at(-1) ?? plain;
    emit(Math.min(cursor.from, to), parent.classes);
    if (at >= to) break;
    const rule = getStyleTags(cursor);
    const own = rule && highlightingFor(state, rule.tags);
    let classes = parent.inherited;
    if (own) classes = classes ? `${classes} ${own}` : own;
    if (!rule?.opaque && cursor.childAfter(at)) {
      parents.push({
        classes,
        inherited: rule?.inherit ? classes : parent.inherited,
      });
      continue;
    }
    emit(Math.min(cursor.to, to), classes);
    while (at < to && !cursor.nextSibling()) {
      if (!cursor.parent()) {
        emit(to, "");
        return;
      }
      emit(Math.min(cursor.to, to), parents.pop()!.classes);
      if (++steps % 64 === 0) yield;
    }
  }
  emit(to, "");
}

/** StreamLanguage deliberately stops at the editor viewport. Extend its own
 * parse when the block follows a known prefix. After a jump or a fold there
 * may be an arbitrarily large hole. Parse only the displayed text in that
 * case, without feeding the hidden source to the stream parser. */
function* streamTree(
  request: MinimapWindow,
  first: number,
  rows: Span[][],
  mode: StreamLanguage<unknown>
) {
  const { state, lines } = request;
  const from = lines[first]![0].from;
  const to = lines[first + rows.length]?.[0].from ?? state.doc.length;
  if (
    (from === 0 || syntaxTreeAvailable(state, from)) &&
    rows.every((row, i) => {
      const line = lines[first + i]!;
      const span = line[0];
      return (
        line.length === 1 &&
        !span.folded &&
        row[0]!.text.length === span.to - span.from
      );
    })
  ) {
    let tree: Tree | null;
    do {
      tree = ensureSyntaxTree(state, to, 1);
      yield;
    } while (!tree);
    return { tree, local: false };
  }
  const doc = Text.of(
    rows.map((row) =>
      row.length === 1 ? row[0]!.text : row.map((span) => span.text).join("")
    )
  );
  const parse = mode.parser.startParse(new DocInput(doc));
  let tree: Tree | null;
  do {
    tree = parse.advance();
    yield;
  } while (!tree);
  return { tree, local: true };
}

function* highlightBlock(
  request: MinimapWindow,
  first: number,
  rows: Span[][]
) {
  const { state, lines } = request;
  const mode = state.facet(language);
  let { tree } = request;
  let local = false;
  const end = lines[first + rows.length - 1]!.at(-1)!.to;
  if (
    mode instanceof StreamLanguage &&
    (tree.length < end || !syntaxTreeAvailable(state, end))
  ) {
    ({ tree, local } = yield* streamTree(request, first, rows, mode));
  }
  let offset = 0;
  for (const [i, row] of rows.entries()) {
    const spans: Span[] = [];
    for (const [j, span] of row.entries()) {
      const from = local ? offset : lines[first + i]![j]!.from;
      if (span === fold || from >= tree.length) {
        spans.push(span);
      } else {
        yield* highlightSpan(state, tree, from, span.text, spans);
      }
      offset += span.text.length;
    }
    offset++;
    rows[i] = spans;
    yield;
  }
}

interface Block {
  rows: Span[][];
  work: Generator<void> | null;
}

/** One instance per mounted canvas. No task owns a captured EditorView. A
 * continuation only runs after the next frame checks the current version. */
export class MinimapRows {
  readonly #blocks = new Map<number, Block>();
  #doc?: Text;
  #lines?: MinimapWindow["lines"];
  #columns = 0;
  #tree?: Tree;

  line(index: number): readonly Span[] {
    const offset = index % BLOCK_LINES;
    return this.#blocks.get(index - offset)!.rows[offset]!;
  }

  prepare(request: MinimapWindow): boolean {
    const { state, tree, lines, columns, start, end, reset } = request;
    if (
      reset ||
      state.doc !== this.#doc ||
      lines !== this.#lines ||
      columns !== this.#columns
    ) {
      this.#blocks.clear();
      this.#doc = state.doc;
      this.#lines = lines;
      this.#columns = columns;
    }
    const first = start - (start % BLOCK_LINES);
    for (const key of this.#blocks.keys()) {
      const last = Math.min(key + BLOCK_LINES, lines.length) - 1;
      if (
        key < first - BLOCK_LINES ||
        key >= end + BLOCK_LINES ||
        (this.#tree &&
          tree !== this.#tree &&
          (tree.length <= this.#tree.length ||
            lines[last]!.at(-1)!.to > this.#tree.length))
      ) {
        this.#blocks.delete(key);
      }
    }
    this.#tree = tree;
    if (!(start < end && columns > 0)) return false;
    let pending = false;
    let finish: (() => void) | undefined;
    const deadline = request.background ? performance.now() + FRAME_MS : 0;
    try {
      for (let key = first; key < end; key += BLOCK_LINES) {
        let block = this.#blocks.get(key);
        if (!block) {
          finish ??= startFilesPhase("minimap-prepare", { mode: "source" });
          const rows: Span[][] = [];
          for (
            let i = key;
            i < Math.min(key + BLOCK_LINES, lines.length);
            i++
          ) {
            rows.push(visibleLine(request, i));
          }
          const work = state.facet(language)
            ? highlightBlock(request, key, rows)
            : null;
          block = { rows, work };
          this.#blocks.set(key, block);
        }
        if (!block.work) continue;
        if (request.background) {
          finish ??= startFilesPhase("minimap-prepare", { mode: "source" });
          while (performance.now() < deadline) {
            if (block.work.next().done) {
              block.work = null;
              break;
            }
          }
        }
        if (block.work) pending = true;
      }
      return pending;
    } finally {
      finish?.();
    }
  }
}
