import type { BuiltinFilesDocumentLanguage } from "@plugins/builtin/files/renderer/document/types.ts";
import {
  cmLanguageExtension,
  LANGUAGE_LABELS,
} from "@plugins/builtin/files/renderer/editor/cm-language.ts";
import { filesLspHighlightLanguage } from "@plugins/builtin/files/renderer/lsp/highlight-language.ts";
import { pierHighlightLanguage } from "@shared/source-editor/fenced-languages.ts";
import { describe, expect, it } from "vitest";

// csv is a data language: source mode stays plain text; the table is primary.
const FENCE_SKIP = new Set<BuiltinFilesDocumentLanguage>([
  "canvas",
  "csv",
  "text",
]);

describe("highlight pipeline lockstep", () => {
  it("resolves hover/fence languages for every builtin editor id except canvas/text", () => {
    for (const id of Object.keys(
      LANGUAGE_LABELS
    ) as BuiltinFilesDocumentLanguage[]) {
      if (FENCE_SKIP.has(id)) {
        continue;
      }
      expect(pierHighlightLanguage(id), `catalog miss: ${id}`).not.toBeNull();
      expect(filesLspHighlightLanguage(id), `hover miss: ${id}`).not.toBeNull();
    }
  });

  it("keeps filesLspHighlightLanguage as the catalog wrapper", () => {
    expect(filesLspHighlightLanguage("graphql")).toBe(
      pierHighlightLanguage("graphql")
    );
    expect(filesLspHighlightLanguage("terraform")).toBe(
      pierHighlightLanguage("hcl")
    );
    expect(filesLspHighlightLanguage("")).toBeNull();
    expect(filesLspHighlightLanguage("not-a-lang")).toBeNull();
  });

  it("strips rustdoc, brace, and title modifiers from fenced language tags", () => {
    const rust = pierHighlightLanguage("rust");
    const ts = pierHighlightLanguage("ts");
    const cpp = pierHighlightLanguage("c++");

    expect(pierHighlightLanguage("rust,no_run")).toBe(rust);
    expect(pierHighlightLanguage("no_run,rust")).toBe(rust);
    expect(pierHighlightLanguage("edition2021,ignore,rs")).toBe(rust);
    expect(pierHighlightLanguage("{.rust}")).toBe(rust);
    expect(pierHighlightLanguage(".rust")).toBe(rust);
    expect(pierHighlightLanguage("ts{1,3}")).toBe(ts);
    expect(pierHighlightLanguage("ts:src/demo.ts")).toBe(ts);
    expect(pierHighlightLanguage("c++,no_run")).toBe(cpp);
    expect(filesLspHighlightLanguage("rust,no_run")).toBe(rust);

    expect(pierHighlightLanguage("no_run")).toBeNull();
    expect(pierHighlightLanguage("text,rust")).toBeNull();
    expect(pierHighlightLanguage("plaintext,diff")).toBeNull();
    expect(pierHighlightLanguage("unknown:main.rs")).toBeNull();
    expect(pierHighlightLanguage("unknown{rust}")).toBeNull();
  });
});

describe("cmLanguageExtension coverage", () => {
  it("returns a highlighter for every builtin language except text/csv", () => {
    for (const id of Object.keys(
      LANGUAGE_LABELS
    ) as BuiltinFilesDocumentLanguage[]) {
      if (id === "text" || id === "csv") {
        expect(cmLanguageExtension(id)).toBeNull();
        continue;
      }
      expect(cmLanguageExtension(id), `editor miss: ${id}`).not.toBeNull();
    }
  });
});
