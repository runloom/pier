import { parseAllDocuments, stringify } from "yaml";
import type { MarkdownFrontmatterField } from "../ir.ts";
import { utf8ByteLengthExceeds } from "../source-budget.ts";

/**
 * Frontmatter above this size skips YAML parsing and falls back to raw text,
 * bounding the parse worker's YAML work on untrusted documents.
 */
export const MARKDOWN_FRONTMATTER_MAX_RAW_BYTES = 64 * 1024;

export interface MarkdownFrontmatterData {
  fields: MarkdownFrontmatterField[];
  /** False when the raw block is not a YAML mapping and must render as text. */
  parsed: boolean;
}

type ScalarValue = bigint | boolean | null | number | string;

function isScalarValue(value: unknown): value is ScalarValue {
  return (
    value === null ||
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean" ||
    typeof value === "bigint"
  );
}

function fieldFromEntry(key: string, value: unknown): MarkdownFrontmatterField {
  if (isScalarValue(value)) {
    return { format: "text", key, value: String(value) };
  }
  if (Array.isArray(value) && value.every(isScalarValue)) {
    return {
      format: "text",
      key,
      value: value.map((item) => String(item)).join(", "),
    };
  }
  return {
    format: "yaml",
    key,
    value: stringify(value, { lineWidth: 0 }).trimEnd(),
  };
}

/**
 * Normalizes a raw YAML frontmatter block into card fields. Never throws: any
 * parse or conversion failure degrades to the raw-text fallback.
 */
export function markdownFrontmatterDataFromYaml(
  raw: string
): MarkdownFrontmatterData {
  if (raw.trim().length === 0) {
    return { fields: [], parsed: true };
  }
  if (utf8ByteLengthExceeds(raw, MARKDOWN_FRONTMATTER_MAX_RAW_BYTES)) {
    return { fields: [], parsed: false };
  }
  try {
    // `parse` with logLevel "silent" swallows errors and returns a partially
    // recovered value, so read the documents and reject any document that
    // reported errors during composition.
    const documents = parseAllDocuments(raw, {
      logLevel: "silent",
      prettyErrors: false,
    });
    // YAML comments (and comment-only blocks) produce no document; treat them
    // as empty metadata rather than a raw fallback card.
    if (documents.length === 0) {
      return { fields: [], parsed: true };
    }
    const document = documents.length === 1 ? documents[0] : undefined;
    if (!document || document.errors.length > 0) {
      return { fields: [], parsed: false };
    }
    const value: unknown = document.toJS({
      mapAsMap: true,
      maxAliasCount: 100,
    });
    if (!(value instanceof Map)) {
      return { fields: [], parsed: false };
    }
    const fields: MarkdownFrontmatterField[] = [];
    for (const [entryKey, entryValue] of value) {
      fields.push(fieldFromEntry(String(entryKey), entryValue));
    }
    return { fields, parsed: true };
  } catch {
    return { fields: [], parsed: false };
  }
}
