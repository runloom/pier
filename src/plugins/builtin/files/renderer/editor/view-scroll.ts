import type { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { MARKDOWN_VIEWPORT_FOCUS_BAND } from "../markdown/cross-mode-anchor.ts";
import type { EditorScrollOffset } from "./view-scroll-capture.ts";

interface EditorSnapshot {
  scroll: EditorScrollOffset;
  selection?: { anchor: number; head: number };
}

export function captureEditorSnapshot(
  view: EditorView | null,
  saved: EditorState | null,
  scroll: EditorScrollOffset
): EditorSnapshot {
  const main = (view?.state ?? saved)?.selection.main;
  return {
    ...(main ? { selection: { anchor: main.anchor, head: main.head } } : {}),
    scroll: { ...scroll },
  };
}

export function applyEditorSnapshot(
  view: EditorView | null,
  snapshot: Partial<EditorSnapshot>,
  current: EditorScrollOffset
): EditorScrollOffset {
  const scroll = snapshot.scroll ? { ...snapshot.scroll } : current;
  if (!view) return scroll;
  if (snapshot.selection) {
    revealFileEditorOffset(view, snapshot.selection);
    return { left: view.scrollDOM.scrollLeft, top: view.scrollDOM.scrollTop };
  }
  if (snapshot.scroll) restoreFileEditorScroll(view, scroll);
  return scroll;
}

/**
 * Generation counter so a later content reveal can invalidate an in-flight
 * pixel scroll restore (mount schedules requestMeasure write that would
 * otherwise clobber preview → source content anchors).
 */
const scrollIntentByView = new WeakMap<EditorView, number>();

function nextScrollIntent(view: EditorView): number {
  const next = (scrollIntentByView.get(view) ?? 0) + 1;
  scrollIntentByView.set(view, next);
  return next;
}

function isCurrentScrollIntent(view: EditorView, intent: number): boolean {
  return scrollIntentByView.get(view) === intent;
}

export function applyFileEditorScrollTop(view: EditorView, top: number): void {
  const intent = nextScrollIntent(view);
  const apply = (): void => {
    if (!isCurrentScrollIntent(view, intent)) {
      return;
    }
    view.scrollDOM.scrollTop = top;
  };
  apply();
  view.requestMeasure({ read: () => undefined, write: apply });
}

export function restoreFileEditorScroll(
  view: EditorView,
  scroll: { left: number; top: number }
): void {
  const intent = nextScrollIntent(view);
  const left = scroll.left;
  const top = scroll.top;
  const apply = () => {
    if (!isCurrentScrollIntent(view, intent)) {
      return;
    }
    view.scrollDOM.scrollLeft = left;
    view.scrollDOM.scrollTop = top;
  };
  apply();
  view.requestMeasure({ read: () => undefined, write: apply });
}

/**
 * Content-first vertical reveal for exclusive mode switch / go-to.
 *
 * Horizontal policy (product): default to the left edge. Cross-mode does not
 * preserve scrollLeft — preview and source do not share an X coordinate.
 * After resetting left, `x: "nearest"` only nudges if the caret would still be
 * off-screen on a long line.
 */
function revealFileEditorOffset(
  view: EditorView,
  selection: { anchor: number; head: number }
): void {
  // Invalidate pending pixel writes. CodeMirror queues scrollIntoView until
  // layout is ready. Dispatching again inside requestMeasure.write re-enters
  // EditorView.update and can overwrite a user's newer selection.
  nextScrollIntent(view);
  const length = view.state.doc.length;
  const anchor = Math.max(0, Math.min(selection.anchor, length));
  const head = Math.max(0, Math.min(selection.head, length));
  view.scrollDOM.scrollLeft = 0;
  view.dispatch({
    effects: EditorView.scrollIntoView(anchor, {
      x: "nearest",
      y: "start",
      yMargin: Math.min(
        MARKDOWN_VIEWPORT_FOCUS_BAND.maxPx,
        view.scrollDOM.clientHeight * MARKDOWN_VIEWPORT_FOCUS_BAND.ratio
      ),
    }),
    selection: { anchor, head },
  });
}
