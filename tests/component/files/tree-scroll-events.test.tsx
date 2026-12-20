import {
  PierFileTree,
  type PierFileTreeApi,
  type PierFileTreeProps,
} from "@pier/ui/file/tree.tsx";
import { usePierFileTreeScrollController } from "@pier/ui/file/tree-scroll-controller.ts";
import * as scrollOwners from "@pier/ui/file/tree-scroll-owner.ts";
import {
  act,
  cleanup,
  fireEvent,
  render,
  waitFor,
} from "@testing-library/react";
import { useRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

type Controller = ReturnType<typeof usePierFileTreeScrollController>;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// jsdom has no layout engine. Deliver a resize to the observed element without
// synthesizing scroll, which a tab becoming visible need not emit.
function observeTreeResize() {
  const callbacks = new Map<Element, () => void>();
  class TreeResizeObserver extends ResizeObserver {
    private readonly callback: ResizeObserverCallback;

    constructor(callback: ResizeObserverCallback) {
      super(callback);
      this.callback = callback;
    }

    override observe(target: Element) {
      callbacks.set(target, () => this.callback([], this));
    }
  }
  vi.stubGlobal("ResizeObserver", TreeResizeObserver);
  return async (scroller: HTMLElement, height: number) => {
    const notify = callbacks.get(scroller);
    if (!notify) {
      throw new Error("Expected the virtual scroller to observe resizes");
    }
    Object.defineProperty(scroller, "clientHeight", {
      configurable: true,
      value: height,
    });
    await act(async () => notify());
  };
}

async function mountRealTree({
  items = Array.from({ length: 100 }, (_, index) => ({
    kind: "file" as const,
    path: `file-${String(index).padStart(2, "0")}.ts`,
  })),
  ...props
}: Partial<
  Pick<
    PierFileTreeProps,
    | "items"
    | "flattenEmptyDirectories"
    | "onOpenItemContextMenu"
    | "onRenamePath"
    | "stickyFolders"
  >
> = {}) {
  const owner = scrollOwners.createFileTreeScrollOwner();
  vi.spyOn(scrollOwners, "createFileTreeScrollOwner").mockReturnValue(owner);
  const api = { current: null as PierFileTreeApi | null };
  const { container } = render(
    <PierFileTree
      {...props}
      items={items}
      label="Project files"
      treeApiRef={api}
    />
  );
  await act(async () => {
    await Promise.resolve();
  });
  const scroller = container
    .querySelector("file-tree-container")
    ?.shadowRoot?.querySelector<HTMLElement>(
      "[data-file-tree-virtualized-scroll]"
    );
  if (!(scroller && api.current)) {
    throw new Error("Expected the real file tree to mount");
  }
  return { api: api.current, owner, scroller };
}

function mountController() {
  let controller: Controller | null = null;
  const scroller = document.createElement("div");
  scroller.setAttribute("data-file-tree-virtualized-scroll", "true");
  const host = document.createElement("file-tree-container");
  host.setAttribute("data-slot", "pier-file-tree");
  host.attachShadow({ mode: "open" }).append(scroller);

  function Harness() {
    const containerRef = useRef<HTMLDivElement>(null);
    controller = usePierFileTreeScrollController({
      containerRef,
      onScrollSnapshotChange: undefined,
      scrollControllerRef: undefined,
    });
    return (
      <div
        ref={(node) => {
          containerRef.current = node;
          node?.append(host);
        }}
      />
    );
  }

  render(<Harness />);
  if (!controller) {
    throw new Error("Expected the scroll controller to mount");
  }
  return { controller: controller as Controller, scroller };
}

async function deliverScroll(scroller: HTMLElement) {
  await act(async () => {
    // Browsers deliver scroll after the write call stack, not inside its setter.
    await Promise.resolve();
    fireEvent.scroll(scroller);
  });
}

describe("file-tree native scroll attribution", () => {
  it.each([
    "file-60.ts",
    "file-61.ts",
  ])("releases the viewport after a context menu on %s without DOM focus", async (path) => {
    const onOpenItemContextMenu = vi.fn();
    const { api, scroller } = await mountRealTree({
      onOpenItemContextMenu,
      stickyFolders: true,
    });
    await act(async () => {
      api.revealPath("file-60.ts", { intent: "explicit", preserveFocus: true });
    });
    const before = scroller.scrollTop;
    expect(before).toBeGreaterThan(120);
    const row = scroller.querySelector(`[data-item-path="${path}"]`);
    if (!row) {
      throw new Error(`Expected ${path} in the virtual window`);
    }
    await act(async () => {
      fireEvent.contextMenu(row, { button: 2 });
    });
    expect(onOpenItemContextMenu).toHaveBeenCalledOnce();
    expect(scroller.scrollTop).toBe(before);

    fireEvent.wheel(scroller, { deltaY: -120 });
    scroller.scrollTop = before - 120;
    await deliverScroll(scroller);
    expect(scroller.scrollTop).toBe(before - 120);
    expect(api.getSelectedPaths()).toEqual([path]);
  });

  it("keeps the search field focused across a selected sticky folder menu and a shorter result list", async () => {
    const resize = observeTreeResize();
    const search = render(
      <input aria-label="Search files" type="search" />
    ).getByRole("searchbox");
    const onOpenItemContextMenu = vi.fn();
    const { api, scroller } = await mountRealTree({
      items: [
        { kind: "directory", path: "docs", hasChildren: true },
        ...Array.from({ length: 60 }, (_, i) => ({
          kind: "file" as const,
          path: `docs/guide-${i}.md`,
        })),
      ],
      onOpenItemContextMenu,
      stickyFolders: true,
    });
    await act(async () => {
      api.setSearch("docs");
      api.revealPath("docs", {
        intent: "explicit",
        preserveFocus: true,
        scroll: "none",
      });
    });
    search.focus();
    scroller.scrollTop = 720;
    await resize(scroller, 240);
    const header = scroller.querySelector(
      '[data-file-tree-sticky-path="docs/"]'
    );
    if (!header) {
      throw new Error("Expected a sticky docs directory");
    }
    expect(api.getSelectedPaths()).toEqual(["docs/"]);
    await act(async () => {
      fireEvent.contextMenu(header, { button: 2 });
    });
    expect(onOpenItemContextMenu).toHaveBeenCalledOnce();
    expect(search).toHaveFocus();
    expect(scroller.scrollTop).toBe(720);
    await act(async () => api.setSearch("guide-41.md"));
    expect(search).toHaveFocus();
    expect(scroller.scrollTop).toBe(0);
    expect(
      scroller.querySelector('[data-item-path="docs/guide-41.md"]')
    ).toBeVisible();
  });

  it("retries focus when a mounted rename input becomes visible without scrolling", async () => {
    const resize = observeTreeResize();
    const { api, scroller } = await mountRealTree({
      onRenamePath: vi.fn(),
      stickyFolders: true,
    });
    scroller.hidden = true;
    await resize(scroller, 0);
    // Chromium rejects focus inside display:none, unlike jsdom.
    const focus = vi
      .spyOn(HTMLInputElement.prototype, "focus")
      .mockImplementation(() => undefined);
    await act(async () => {
      api.startRenaming("file-02.ts");
    });
    const input = scroller.querySelector<HTMLInputElement>(
      "[data-item-rename-input]"
    );
    expect(input?.value).toBe("file-02.ts");
    expect((scroller.getRootNode() as ShadowRoot).activeElement).toBeNull();
    focus.mockRestore();
    scroller.hidden = false;
    await resize(scroller, 360);
    expect((scroller.getRootNode() as ShadowRoot).activeElement).toBe(input);
    expect(input?.selectionStart).toBe(0);
    expect(input?.selectionEnd).toBe("file-02.ts".length);
    input?.setRangeText("new.ts");
    expect(input?.value).toBe("new.ts");
    expect(scroller.scrollTop).toBe(0);
  });

  it("reveals an editable directory when its expanded descendants would cover the whole viewport", async () => {
    const resize = observeTreeResize();
    const onRenamePath = vi.fn();
    const { api, scroller } = await mountRealTree({
      flattenEmptyDirectories: false,
      items: [
        ...Array.from({ length: 16 }, (_, i) => ({
          kind: "directory" as const,
          path: i ? `d${i}` : "d0-needle",
        })),
        ...Array.from({ length: 16 }, (_, i) => ({
          kind: "directory" as const,
          hasChildren: true,
          path: `needle${"/a".repeat(i)}`,
        })),
        { kind: "file", path: `needle${"/a".repeat(15)}/file.ts` },
      ],
      onRenamePath,
      stickyFolders: true,
    });
    await resize(scroller, 96);
    await act(async () => api.setSearch("needle"));
    expect(scroller.querySelector('[data-item-path="needle/"]')).toBeVisible();
    // End an alternating scroll loop deterministically if it regresses.
    let top = 0;
    let writes = 0;
    Object.defineProperty(scroller, "scrollTop", {
      configurable: true,
      get: () => top,
      set: (value: number) => {
        if (++writes <= 8) top = value;
      },
    });
    await act(async () => {
      api.startRenaming("needle");
    });
    const input = scroller.querySelector<HTMLInputElement>(
      "[data-item-rename-input]"
    );
    if (!input) throw new Error("The directory must have an editable row");
    expect(input.closest("[data-item-parked]")).toBeNull();
    expect((scroller.getRootNode() as ShadowRoot).activeElement).toBe(input);
    expect(writes).toBeLessThan(8);
    await act(async () => {
      fireEvent.input(input, { target: { value: "renamed" } });
      fireEvent.keyDown(input, { key: "Enter" });
    });
    expect(onRenamePath).toHaveBeenCalledWith({
      from: "needle",
      to: "renamed",
      isFolder: true,
    });
    expect(
      scroller.querySelector(
        '[data-item-path="renamed/"]:not([data-item-parked])'
      )
    ).toHaveAttribute("data-item-selected");
  });

  it("waits for a viewport change when an offscreen rename cannot scroll", async () => {
    const { api, scroller } = await mountRealTree({
      onRenamePath: vi.fn(),
      stickyFolders: true,
    });
    await act(async () => {
      api.revealPath("file-90.ts", { preserveFocus: true, scroll: "none" });
    });
    // A hidden tab rejects scroll writes. Bound the simulation so a regression
    // can fail the assertion without trapping the test runner in microtasks.
    let top = 0;
    let blocked = 0;
    let hidden = true;
    Object.defineProperty(scroller, "scrollTop", {
      configurable: true,
      get: () => top,
      set: (next: number) => {
        if (hidden && ++blocked <= 4) {
          return;
        }
        top = next;
      },
    });
    await act(async () => {
      expect(api.startRenaming("file-90.ts")).toBe(true);
    });
    expect(scroller.scrollTop).toBe(0);
    expect(scroller.querySelector("[data-item-rename-input]")).toBeNull();

    hidden = false;
    await deliverScroll(scroller);
    const input = scroller.querySelector<HTMLInputElement>(
      "[data-item-rename-input]"
    );
    expect(input?.value).toBe("file-90.ts");
    expect((scroller.getRootNode() as ShadowRoot).activeElement).toBe(input);
  });

  it("keeps ownership through the real tree's deferred offscreen reveal", async () => {
    const { api, owner, scroller } = await mountRealTree();
    const onClaim = vi.fn();
    owner.subscribeUserClaim(onClaim);

    await act(async () => {
      expect(
        api.revealPath("file-90.ts", {
          intent: "explicit",
          preserveFocus: true,
        })
      ).toBe(true);
      // The model queues a request; Preact writes scrollTop after this stack.
      expect(scroller.scrollTop).toBe(0);
      expect(owner.isRevealActive()).toBe(true);
      await Promise.resolve();
    });
    expect(scroller.scrollTop).toBeGreaterThan(1000);
    await deliverScroll(scroller);

    expect(onClaim).not.toHaveBeenCalled();
    expect(owner.isRevealActive()).toBe(true);
    expect(owner.isUserScrolling()).toBe(false);
    await waitFor(() => expect(owner.isRevealActive()).toBe(false));
  });

  it.each([
    "wheel",
    "touchmove",
    "keydown",
    "scrollbar",
  ])("cancels the real tree's deferred write when %s input takes over", async (gesture) => {
    const { api, owner, scroller } = await mountRealTree();

    await act(async () => {
      api.revealPath("file-90.ts", {
        intent: "explicit",
        preserveFocus: true,
      });
      if (gesture === "scrollbar") {
        scroller.scrollTop = 100;
        fireEvent.scroll(scroller);
      } else if (gesture === "keydown") {
        fireEvent.keyDown(scroller, { key: "PageDown" });
      } else if (gesture === "touchmove") {
        fireEvent.touchMove(scroller);
      } else {
        fireEvent.wheel(scroller, { deltaY: 100 });
      }
      await Promise.resolve();
    });

    expect(scroller.scrollTop).toBe(gesture === "scrollbar" ? 100 : 0);
    expect(owner.isRevealActive()).toBe(false);
    expect(owner.isUserScrolling()).toBe(true);
  });

  it("lets a later select-only request cancel an unprocessed scroll", async () => {
    const { api, scroller } = await mountRealTree();
    await act(async () => {
      api.revealPath("file-90.ts", { intent: "explicit", preserveFocus: true });
      api.revealPath("file-10.ts", {
        intent: "explicit",
        preserveFocus: true,
        scroll: "none",
      });
      await Promise.resolve();
    });
    expect(scroller.scrollTop).toBe(0);
  });

  it("lets a native scrollbar take over after the real reveal scroll event", async () => {
    const { api, owner, scroller } = await mountRealTree();
    await act(async () => {
      api.revealPath("file-90.ts", { intent: "explicit", preserveFocus: true });
      await Promise.resolve();
    });
    await deliverScroll(scroller);
    expect(owner.isRevealActive()).toBe(true);

    scroller.scrollTop -= 100;
    await deliverScroll(scroller);
    expect(owner.isRevealActive()).toBe(false);
    expect(owner.isUserScrolling()).toBe(true);

    // A new explicit reveal remains usable after the user took ownership.
    await act(async () => {
      api.revealPath("file-80.ts", { intent: "explicit", preserveFocus: true });
      await Promise.resolve();
    });
    await deliverScroll(scroller);
    expect(owner.isRevealActive()).toBe(true);
  });

  it("does not consume user scroll after a real reveal that needs no movement", async () => {
    const { api, owner, scroller } = await mountRealTree();
    await act(async () => {
      api.revealPath("file-00.ts", {
        intent: "explicit",
        preserveFocus: true,
        scroll: "nearest",
      });
      await Promise.resolve();
    });
    expect(scroller.scrollTop).toBe(0);
    scroller.scrollTop = 100;
    await deliverScroll(scroller);
    expect(owner.isRevealActive()).toBe(false);
    expect(owner.isUserScrolling()).toBe(true);
  });

  it("keeps reveal ownership when a host write emits an asynchronous scroll", async () => {
    const { controller, scroller } = mountController();
    const onClaim = vi.fn();
    controller.scrollOwner.subscribeUserClaim(onClaim);
    controller.beginProgrammaticScroll();
    controller.withProgrammaticScroll(() => {
      scroller.scrollTop = 240;
    });
    await deliverScroll(scroller);

    expect(onClaim).not.toHaveBeenCalled();
    expect(controller.scrollOwner.isRevealActive()).toBe(true);
    expect(controller.scrollOwner.isUserScrolling()).toBe(false);
  });

  it("lets wheel input take over before a pending host scroll event", async () => {
    const { controller, scroller } = mountController();
    controller.beginProgrammaticScroll();
    controller.withProgrammaticScroll(() => {
      scroller.scrollTop = 240;
    });
    fireEvent.wheel(scroller, { deltaY: -100 });
    await deliverScroll(scroller);

    expect(controller.scrollOwner.isRevealActive()).toBe(false);
    expect(controller.scrollOwner.isUserScrolling()).toBe(true);
  });

  it("recognizes native scrollbar movement to a different position as user input", async () => {
    const { controller, scroller } = mountController();
    controller.beginProgrammaticScroll();
    controller.withProgrammaticScroll(() => {
      scroller.scrollTop = 240;
    });
    scroller.scrollTop = 140;
    await deliverScroll(scroller);

    expect(controller.scrollOwner.isRevealActive()).toBe(false);
    expect(controller.scrollOwner.isUserScrolling()).toBe(true);
  });
});
