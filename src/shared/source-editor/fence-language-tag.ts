/**
 * Normalize fenced code block language tokens (e.g. `rust,no_run`,
 * `no_run,rust`, `ts{1,3}`, `ts:app.ts`, `{.rust}`) against a caller-supplied
 * language lookup without pulling editor or highlighter dependencies into
 * workers.
 */

const WHITESPACE_RE = /\s/;

const PLAIN_LANGUAGE_TAGS: Record<string, true> = {
  nohighlight: true,
  none: true,
  plain: true,
  plaintext: true,
  text: true,
  txt: true,
};

function stripLeadingDot(value: string): string {
  return value.startsWith(".") ? value.slice(1) : value;
}

function stripBraceAndColonSuffix(token: string): string {
  // Pandoc-style braced class list: `{.rust}` or `{.rust,no_run}`.
  if (token.startsWith("{")) {
    const close = token.indexOf("}");
    return (close === -1 ? token.slice(1) : token.slice(1, close)).trim();
  }
  // Strip line-highlight / attribute blocks (`ts{1,3}`) and filename titles (`ts:app.ts`).
  const braceIndex = token.indexOf("{");
  const withoutBrace = braceIndex === -1 ? token : token.slice(0, braceIndex);
  const colonIndex = withoutBrace.indexOf(":");
  return colonIndex === -1 ? withoutBrace : withoutBrace.slice(0, colonIndex);
}

/**
 * Resolve a raw fenced code language string against `lookup`.
 * Exact matches win first so ids with punctuation (`c++`, `c#`, `f#`) are never split.
 */
export function resolveFenceLanguageTag<T>(
  raw: string,
  lookup: (tag: string) => T | null
): T | null {
  const trimmed = raw.trim().toLowerCase();
  if (trimmed.length === 0) {
    return null;
  }

  // CommonMark info strings separate the language tag from meta by whitespace.
  const spaceIndex = trimmed.search(WHITESPACE_RE);
  const firstToken = spaceIndex === -1 ? trimmed : trimmed.slice(0, spaceIndex);
  if (firstToken.length === 0) {
    return null;
  }

  const exact = lookup(firstToken);
  if (exact !== null) {
    return exact;
  }

  const cleaned = stripBraceAndColonSuffix(firstToken);
  if (cleaned.length === 0) {
    return null;
  }

  const direct = lookup(stripLeadingDot(cleaned));
  if (direct !== null) {
    return direct;
  }

  if (!cleaned.includes(",")) {
    return null;
  }

  const parts = cleaned.split(",");
  const firstPart = stripLeadingDot((parts[0] ?? "").trim());
  if (Object.hasOwn(PLAIN_LANGUAGE_TAGS, firstPart)) {
    return null;
  }

  for (const part of parts) {
    const candidate = stripLeadingDot(part.trim());
    if (candidate.length === 0) {
      continue;
    }
    const matched = lookup(candidate);
    if (matched !== null) {
      return matched;
    }
  }

  return null;
}
