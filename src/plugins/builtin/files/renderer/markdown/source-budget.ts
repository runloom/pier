/**
 * Markdown source byte budget. Leaf module: the renderer main thread (runtime,
 * code-highlighter) imports this instead of parser.ts so the YAML parser stays
 * out of the startup chunk. The metadata-card normalizer shares the same byte
 * counting instead of keeping a second copy.
 */
export const MARKDOWN_MAX_SOURCE_BYTES = 10 * 1024 * 1024;

/**
 * UTF-8 byte length counted per code point. With `limit`, counting stops once
 * the length exceeds it; the returned value is then only guaranteed to be
 * greater than `limit`.
 */
export function utf8ByteLength(
  value: string,
  limit = Number.POSITIVE_INFINITY
): number {
  let bytes = 0;
  for (const character of value) {
    const codePoint = character.codePointAt(0) ?? 0;
    if (codePoint <= 0x7f) {
      bytes += 1;
    } else if (codePoint <= 0x7_ff) {
      bytes += 2;
    } else if (codePoint <= 0xff_ff) {
      bytes += 3;
    } else {
      bytes += 4;
    }
    if (bytes > limit) {
      return bytes;
    }
  }
  return bytes;
}

/** True when `value` exceeds `limit` UTF-8 bytes; stops counting early. */
export function utf8ByteLengthExceeds(value: string, limit: number): boolean {
  return utf8ByteLength(value, limit) > limit;
}

export function markdownSourceFitsByteLimit(
  source: string,
  limit = MARKDOWN_MAX_SOURCE_BYTES
): boolean {
  return !utf8ByteLengthExceeds(source, limit);
}
