import {
  MARKDOWN_FRONTMATTER_MAX_RAW_BYTES,
  markdownFrontmatterDataFromYaml,
} from "@plugins/builtin/files/renderer/markdown/frontmatter/fields.ts";
import {
  parseMarkdownRequest,
  parseMarkdownToIr,
} from "@plugins/builtin/files/renderer/markdown/parser.ts";
import { describe, expect, it } from "vitest";

describe("markdown frontmatter normalizer", () => {
  it("maps top-level scalars and scalar arrays to text fields in source order", () => {
    const data = markdownFrontmatterDataFromYaml(
      "title: Hello\ncount: 42\nenabled: true\nlimit: null\ntags: [alpha, beta]"
    );

    expect(data).toEqual({
      fields: [
        { format: "text", key: "title", value: "Hello" },
        { format: "text", key: "count", value: "42" },
        { format: "text", key: "enabled", value: "true" },
        { format: "text", key: "limit", value: "null" },
        { format: "text", key: "tags", value: "alpha, beta" },
      ],
      parsed: true,
    });
  });

  it("renders nested maps and arrays of maps as compact YAML", () => {
    const nested = markdownFrontmatterDataFromYaml(
      "nested:\n  x: 1\n  list: [2, 3]"
    );
    expect(nested.fields).toEqual([
      {
        format: "yaml",
        key: "nested",
        value: "x: 1\nlist:\n  - 2\n  - 3",
      },
    ]);

    const objects = markdownFrontmatterDataFromYaml("objects:\n  - name: one");
    expect(objects.fields).toEqual([
      { format: "yaml", key: "objects", value: "- name: one" },
    ]);
  });

  it("keeps block scalar line breaks in text fields", () => {
    const data = markdownFrontmatterDataFromYaml("lines: |\n  one\n  two");
    expect(data.fields).toEqual([
      { format: "text", key: "lines", value: "one\ntwo\n" },
    ]);
  });

  it("preserves numeric-like key order instead of sorting", () => {
    const data = markdownFrontmatterDataFromYaml("2: b\n1: a");
    expect(data.fields.map((field) => field.key)).toEqual(["2", "1"]);
  });

  it("treats prototype keys as ordinary text and never pollutes objects", () => {
    const data = markdownFrontmatterDataFromYaml("__proto__: polluted");
    expect(data.fields).toEqual([
      { format: "text", key: "__proto__", value: "polluted" },
    ]);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it("treats empty content and an empty mapping as parsed with no fields", () => {
    expect(markdownFrontmatterDataFromYaml("")).toEqual({
      fields: [],
      parsed: true,
    });
    expect(markdownFrontmatterDataFromYaml("{}")).toEqual({
      fields: [],
      parsed: true,
    });
  });

  it("treats comment-only frontmatter as empty", () => {
    expect(markdownFrontmatterDataFromYaml("# just a note")).toEqual({
      fields: [],
      parsed: true,
    });

    const document = parseMarkdownToIr("---\n# just a note\n---\nBody");
    expect(document.blocks[0]).toMatchObject({
      fields: [],
      kind: "frontmatter",
      parsed: true,
      raw: "# just a note",
    });
    expect(document.blocks[1]).toMatchObject({ kind: "paragraph" });
    expect(document.headings).toEqual([]);
  });

  it("falls back to unparsed for invalid YAML and non-mapping roots", () => {
    expect(markdownFrontmatterDataFromYaml("title: [unclosed")).toEqual({
      fields: [],
      parsed: false,
    });
    expect(markdownFrontmatterDataFromYaml("- a\n- b")).toEqual({
      fields: [],
      parsed: false,
    });
    expect(markdownFrontmatterDataFromYaml("hello")).toEqual({
      fields: [],
      parsed: false,
    });
  });

  it("parses exactly at the byte limit and falls back just above it", () => {
    const exact = `k: ${"a".repeat(MARKDOWN_FRONTMATTER_MAX_RAW_BYTES - 3)}`;
    expect(markdownFrontmatterDataFromYaml(exact).parsed).toBe(true);

    const over = `${exact}a`;
    expect(markdownFrontmatterDataFromYaml(over)).toEqual({
      fields: [],
      parsed: false,
    });

    const multibyte = `k: ${"界".repeat(22_000)}`;
    expect(markdownFrontmatterDataFromYaml(multibyte)).toEqual({
      fields: [],
      parsed: false,
    });
  });

  it("returns structured-clone-safe data", () => {
    const data = markdownFrontmatterDataFromYaml(
      "title: Hello\nnested:\n  x: 1"
    );
    expect(JSON.parse(JSON.stringify(data))).toEqual(data);
  });
});

describe("Markdown frontmatter parsing", () => {
  it("turns a leading YAML block into one frontmatter IR block", () => {
    const source = [
      "---",
      "title: Hello",
      "draft: false",
      "tags:",
      "  - alpha",
      "  - beta",
      "---",
      "",
      "# Body",
    ].join("\n");
    const document = parseMarkdownToIr(source);

    expect(document.blocks[0]).toMatchObject({
      fields: [
        { format: "text", key: "title", value: "Hello" },
        { format: "text", key: "draft", value: "false" },
        { format: "text", key: "tags", value: "alpha, beta" },
      ],
      kind: "frontmatter",
      parsed: true,
      range: {
        endLine: 7,
        endOffset: source.indexOf("---", 3) + 3,
        startLine: 1,
        startOffset: 0,
      },
      raw: "title: Hello\ndraft: false\ntags:\n  - alpha\n  - beta",
    });
    expect(document.blocks[1]).toMatchObject({
      depth: 1,
      id: "body",
      kind: "heading",
      range: { startLine: 9 },
    });
    expect(document.headings.map((heading) => heading.id)).toEqual(["body"]);
    expect(document.plainText).toBe("Body");
    expect(document.sourceLength).toBe(source.length);
  });

  it("does not turn YAML values into headings or outline entries", () => {
    const document = parseMarkdownToIr(
      '---\ntitle: "# Not a heading"\n---\n\n# Real'
    );

    expect(document.blocks[0]).toMatchObject({
      fields: [{ format: "text", key: "title", value: "# Not a heading" }],
      kind: "frontmatter",
      parsed: true,
    });
    expect(document.headings.map((heading) => heading.text)).toEqual(["Real"]);
  });

  it("keeps invalid YAML as a raw fallback instead of failing the parse", () => {
    const source = "---\ntitle: [unclosed\n---\nBody";
    const document = parseMarkdownToIr(source);
    const response = parseMarkdownRequest({
      requestId: "request-1",
      revision: "revision-1",
      sessionId: "session-1",
      source,
      type: "parse",
    });

    expect(document.blocks[0]).toMatchObject({
      fields: [],
      kind: "frontmatter",
      parsed: false,
      raw: "title: [unclosed",
    });
    expect(response.type).toBe("parsed");
  });

  it("marks a non-mapping root as unparsed and preserves the raw text", () => {
    const document = parseMarkdownToIr("---\n- a\n- b\n---\nBody");

    expect(document.blocks[0]).toMatchObject({
      fields: [],
      kind: "frontmatter",
      parsed: false,
      raw: "- a\n- b",
    });
    expect(document.blocks[1]).toMatchObject({ kind: "paragraph" });
  });

  it("renders empty frontmatter blocks without fields", () => {
    const empty = parseMarkdownToIr("---\n---\nBody");
    expect(empty.blocks[0]).toMatchObject({
      fields: [],
      kind: "frontmatter",
      parsed: true,
      raw: "",
    });
    expect(empty.blocks[1]).toMatchObject({ kind: "paragraph" });

    const emptyMapping = parseMarkdownToIr("---\n{}\n---\nBody");
    expect(emptyMapping.blocks[0]).toMatchObject({
      fields: [],
      kind: "frontmatter",
      parsed: true,
    });
  });

  it("keeps line ranges correct for CRLF sources", () => {
    const document = parseMarkdownToIr(
      "---\r\ntitle: Hello\r\n---\r\n\r\nBody"
    );

    expect(document.blocks[0]).toMatchObject({
      fields: [{ format: "text", key: "title", value: "Hello" }],
      kind: "frontmatter",
      range: { endLine: 3, endOffset: 22, startLine: 1, startOffset: 0 },
      raw: "title: Hello",
    });
    expect(document.headings).toEqual([]);
  });

  it("keeps mid-document thematic breaks unchanged", () => {
    const document = parseMarkdownToIr("Before\n\n---\n\nAfter");

    expect(document.blocks.map((block) => block.kind)).toEqual([
      "paragraph",
      "thematicBreak",
      "paragraph",
    ]);
    expect(document.blocks[1]).toMatchObject({ range: { startLine: 3 } });
  });

  it("does not treat an unterminated leading rule as frontmatter", () => {
    const document = parseMarkdownToIr("---\nnot frontmatter");

    expect(document.blocks[0]).toMatchObject({ kind: "thematicBreak" });
    expect(document.blocks.some((block) => block.kind === "frontmatter")).toBe(
      false
    );
  });

  it("leaves TOML frontmatter out of scope", () => {
    const document = parseMarkdownToIr('+++\ntitle = "x"\n+++\nBody');

    expect(document.blocks.some((block) => block.kind === "frontmatter")).toBe(
      false
    );
  });

  it("captures a leading rule closed by a later rule as raw frontmatter", () => {
    const document = parseMarkdownToIr("---\nintro\n\nmore\n---\n\n# Body");

    expect(document.blocks[0]).toMatchObject({
      fields: [],
      kind: "frontmatter",
      parsed: false,
      raw: "intro\n\nmore",
    });
    expect(document.headings.map((heading) => heading.id)).toEqual(["body"]);
  });

  it("falls back to raw text for oversized frontmatter without failing", () => {
    const source = `---\nkey: ${"a".repeat(70_000)}\n---\n\nBody`;
    const response = parseMarkdownRequest({
      requestId: "request-2",
      revision: "revision-2",
      sessionId: "session-2",
      source,
      type: "parse",
    });

    expect(response.type).toBe("parsed");
    if (response.type !== "parsed") {
      return;
    }
    expect(response.document.blocks[0]).toMatchObject({
      fields: [],
      kind: "frontmatter",
      parsed: false,
    });
  });
});
