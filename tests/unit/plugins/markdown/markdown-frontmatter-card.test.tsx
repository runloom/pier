import { parseMarkdownToIr } from "@plugins/builtin/files/renderer/markdown/parser.ts";
import { MarkdownPreview } from "@plugins/builtin/files/renderer/markdown/preview.tsx";
import {
  type MarkdownRuntime,
  paginateMarkdownDocument,
} from "@plugins/builtin/files/renderer/markdown/runtime.ts";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

function immediateRuntime(): MarkdownRuntime {
  return {
    closeSession: vi.fn(),
    dispose: vi.fn(),
    parse: vi.fn(async (input) => {
      const document = parseMarkdownToIr(input.source);
      return {
        document,
        pagination: paginateMarkdownDocument(document),
        revision: input.revision,
        status: "parsed" as const,
      };
    }),
    setSessionVisible: vi.fn(),
  };
}

const source = { kind: "disk" as const, path: "SKILL.md", root: "/repo" };

function renderPreview({
  onJumpToSource,
  sessionId,
  value,
}: {
  onJumpToSource?: (offset: number) => void;
  sessionId: string;
  value: string;
}) {
  return render(
    <MarkdownPreview
      onJumpToSource={onJumpToSource}
      openExternal={vi.fn()}
      runtime={immediateRuntime()}
      sessionId={sessionId}
      source={source}
      value={value}
    />
  );
}

async function findCard(container: HTMLElement): Promise<HTMLElement> {
  return waitFor(() => {
    const node = container.querySelector<HTMLElement>(".md-frontmatter");
    expect(node).toBeTruthy();
    return node as HTMLElement;
  });
}

describe("Markdown frontmatter card", () => {
  it("renders every top-level field as a static definition list", async () => {
    const { container } = renderPreview({
      sessionId: "markdown-frontmatter-fields",
      value: [
        "---",
        "name: demo",
        "description: A demo",
        "nested:",
        "  x: 1",
        "---",
        "# Body",
      ].join("\n"),
    });
    const card = await findCard(container);

    expect(card.getAttribute("data-source-line")).toBe("1");
    expect(card.getAttribute("data-source-end-line")).toBe("6");
    expect(card.getAttribute("data-source-offset")).toBe("0");
    expect(
      [...card.querySelectorAll(".md-frontmatter-key")].map(
        (node) => node.textContent
      )
    ).toEqual(["name", "description", "nested"]);
    expect(card.querySelector(".md-frontmatter-yaml")?.textContent).toContain(
      "x: 1"
    );
    expect(container.querySelector("h2")?.textContent ?? "").not.toContain(
      "name:"
    );
    expect(
      card.querySelector("button, a, input, textarea, select, [tabindex]")
    ).toBeNull();
    expect(await screen.findByRole("heading", { name: "Body" })).toBeVisible();
  });

  it("falls back to the verbatim raw block when YAML is invalid", async () => {
    const { container } = renderPreview({
      sessionId: "markdown-frontmatter-raw",
      value: "---\ntitle: [unclosed\n---\n\nBody",
    });
    const card = await findCard(container);

    expect(card.querySelector("pre.md-frontmatter-raw")?.textContent).toBe(
      "title: [unclosed"
    );
    expect(card.querySelector("dt")).toBeNull();
    expect(screen.getByText("Body")).toBeVisible();
  });

  it("renders distinct YAML keys that stringify identically", async () => {
    const { container } = renderPreview({
      sessionId: "markdown-frontmatter-typed-keys",
      value: '---\n1: number\n"1": string\n---\n\nBody',
    });
    const card = await findCard(container);

    // `1:` (number) and `"1":` (string) are distinct YAML keys but both
    // display as "1"; every field must still render.
    expect(
      [...card.querySelectorAll(".md-frontmatter-key")].map(
        (node) => node.textContent
      )
    ).toEqual(["1", "1"]);
    expect(
      [...card.querySelectorAll(".md-frontmatter-value")].map(
        (node) => node.textContent
      )
    ).toEqual(["number", "string"]);
  });

  it("does not render an empty shell for an empty mapping", async () => {
    const { container } = renderPreview({
      sessionId: "markdown-frontmatter-empty-mapping",
      value: "---\n{}\n---\n\nBody",
    });

    expect(await screen.findByText("Body")).toBeVisible();
    expect(container.querySelector(".md-frontmatter")).toBeNull();
  });

  it("does not render an empty shell for a bare frontmatter fence", async () => {
    const { container } = renderPreview({
      sessionId: "markdown-frontmatter-bare",
      value: "---\n---\n\nBody",
    });

    expect(await screen.findByText("Body")).toBeVisible();
    expect(container.querySelector(".md-frontmatter")).toBeNull();
  });

  it("renders metadata values as text, never as HTML", async () => {
    const { container } = renderPreview({
      sessionId: "markdown-frontmatter-escape",
      value: "---\ntitle: <img src=x onerror=alert(1)>\n---\n\nBody",
    });
    const card = await findCard(container);

    expect(card.querySelector(".md-frontmatter-value")?.textContent).toBe(
      "<img src=x onerror=alert(1)>"
    );
    expect(container.querySelector("img")).toBeNull();
  });

  it("jumps to source only on Alt+double-click", async () => {
    const onJumpToSource = vi.fn();
    const { container } = renderPreview({
      onJumpToSource,
      sessionId: "markdown-frontmatter-source-jump",
      value: "---\nname: demo\n---\n\nBody",
    });
    const card = await findCard(container);

    fireEvent.doubleClick(card);
    expect(onJumpToSource).not.toHaveBeenCalled();

    fireEvent.doubleClick(card, { altKey: true });
    expect(onJumpToSource).toHaveBeenCalledWith(0);
  });
});
