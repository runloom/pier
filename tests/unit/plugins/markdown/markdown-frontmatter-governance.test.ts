import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const SPEC =
  "docs/superpowers/specs/2026-12-09-markdown-frontmatter-metadata-card-gold-standard.md";
const PARSER = "src/plugins/builtin/files/renderer/markdown/parser.ts";
const IR = "src/plugins/builtin/files/renderer/markdown/ir.ts";
const RENDERER = "src/plugins/builtin/files/renderer/markdown/ir-renderer.tsx";
const SEARCH = "src/plugins/builtin/files/renderer/markdown/search.ts";
const COMMENTS =
  "src/plugins/builtin/files/renderer/markdown/comments/block-text.ts";
const CARD = "src/plugins/builtin/files/renderer/markdown/frontmatter/card.tsx";
const FIELDS =
  "src/plugins/builtin/files/renderer/markdown/frontmatter/fields.ts";
const RUNTIME = "src/plugins/builtin/files/renderer/markdown/runtime.ts";
const HIGHLIGHTER =
  "src/plugins/builtin/files/renderer/markdown/code-highlighter.ts";
const SOURCE_BUDGET =
  "src/plugins/builtin/files/renderer/markdown/source-budget.ts";

function read(rel: string): string {
  return readFileSync(join(ROOT, rel), "utf8");
}

describe("markdown frontmatter metadata card gold standard", () => {
  it("documents the contract in the 2026-12-09 spec", () => {
    const spec = read(SPEC);
    for (const needle of [
      "frontmatter",
      "remark-frontmatter",
      "64 KiB",
      "md-frontmatter",
      "一句话终态",
      "明确不做",
    ]) {
      expect(spec).toContain(needle);
    }
  });

  it("parses YAML frontmatter and keeps it out of plain text", () => {
    const parser = read(PARSER);
    expect(parser).toContain("remarkFrontmatter");
    expect(parser).toContain('case "yaml"');
    expect(parser).toContain('child.type !== "yaml"');
    expect(parser).toContain("markdownFrontmatterDataFromYaml");
  });

  it("declares the IR contract", () => {
    const ir = read(IR);
    expect(ir).toContain("MarkdownFrontmatterField");
    expect(ir).toContain('kind: "frontmatter"');
    expect(ir).toContain("parsed: boolean");
  });

  it("renders the card through the IR renderer", () => {
    const renderer = read(RENDERER);
    expect(renderer).toContain('case "frontmatter"');
    expect(renderer).toContain("MarkdownFrontmatterCard");
  });

  it("keeps metadata out of preview search", () => {
    const search = read(SEARCH);
    expect(search).not.toContain('"frontmatter"');
  });

  it("excludes metadata from comment text explicitly", () => {
    const comments = read(COMMENTS);
    const caseStart = comments.indexOf('case "frontmatter":');
    expect(caseStart).toBeGreaterThanOrEqual(0);
    expect(comments.slice(caseStart, caseStart + 80)).toContain('return "";');
  });

  it("pins remark-frontmatter to an exact version", () => {
    const pkg = JSON.parse(read("package.json")) as {
      dependencies: Record<string, string>;
    };
    expect(pkg.dependencies["remark-frontmatter"]).toMatch(/^\d+\.\d+\.\d+$/u);
  });

  it("keeps the yaml parser out of the renderer startup graph", () => {
    // runtime.ts and code-highlighter.ts run on the renderer main thread;
    // importing parser.ts from them would pull frontmatter/fields.ts -> yaml
    // into the startup chunk. The byte budget lives in a leaf module instead.
    expect(read(RUNTIME)).not.toContain('from "./parser.ts"');
    expect(read(HIGHLIGHTER)).not.toContain('from "./parser.ts"');
    const budget = read(SOURCE_BUDGET);
    expect(budget).toContain("MARKDOWN_MAX_SOURCE_BYTES");
    expect(budget).toContain("markdownSourceFitsByteLimit");
    expect(budget).not.toContain("frontmatter");
    expect(budget).not.toContain('from "./parser.ts"');
  });

  it("shares the UTF-8 byte budget with the frontmatter normalizer", () => {
    // One byte-count implementation: fields.ts consumes the leaf module that
    // runtime/highlighter already use, instead of duplicating the loop.
    const budget = read(SOURCE_BUDGET);
    expect(budget).toContain("export function utf8ByteLength");
    expect(budget).toContain("export function utf8ByteLengthExceeds");

    const fields = read(FIELDS);
    expect(fields).toContain('from "../source-budget.ts"');
    expect(fields).toContain("utf8ByteLengthExceeds");
    expect(fields).not.toContain("codePointAt");
  });

  it("keeps the card static and token-driven", () => {
    const card = read(CARD);
    expect(card).not.toContain("@pier/ui/card");
    expect(card).not.toContain("dangerouslySetInnerHTML");
    expect(card).not.toContain("<button");
    expect(card).toContain("sourceBlockProps");

    const fields = read(FIELDS);
    expect(fields).toContain("MARKDOWN_FRONTMATTER_MAX_RAW_BYTES = 64 * 1024");
    expect(fields).toContain("parseAllDocuments");
    expect(fields).toContain("parsed: false");
  });
});
