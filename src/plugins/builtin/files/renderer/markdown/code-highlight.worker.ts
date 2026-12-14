import { resolveFenceLanguageTag } from "@shared/source-editor/fence-language-tag.ts";
import type { ThemeRegistration } from "shiki";
// `shiki/bundle/web` ships only web-centric languages (no rust / go / toml …),
// so those fences silently fell back to plain text.
import {
  type BundledLanguage,
  type BundledTheme,
  bundledLanguages,
  bundledThemes,
  codeToTokens,
} from "shiki/bundle/full";
import type {
  MarkdownCodeHighlightRequest,
  MarkdownCodeHighlightResponse,
} from "./code-highlight-protocol.ts";

const FALLBACK_DARK_THEME: BundledTheme = "github-dark";
const FALLBACK_LIGHT_THEME: BundledTheme = "github-light";
const themeRegistrations = new Map<string, ThemeRegistration>();

function lookupBundledLanguage(tag: string): BundledLanguage | null {
  return Object.hasOwn(bundledLanguages, tag) ? (tag as BundledLanguage) : null;
}

function bundledTheme(value: string): BundledTheme {
  if (Object.hasOwn(bundledThemes, value)) return value as BundledTheme;
  return value.toLowerCase().includes("light")
    ? FALLBACK_LIGHT_THEME
    : FALLBACK_DARK_THEME;
}

function requestTheme(
  request: MarkdownCodeHighlightRequest
): BundledTheme | ThemeRegistration {
  if (request.themeRegistration?.name === request.theme) {
    themeRegistrations.set(
      request.theme,
      request.themeRegistration as ThemeRegistration
    );
  }
  return themeRegistrations.get(request.theme) ?? bundledTheme(request.theme);
}

async function highlight(
  request: MarkdownCodeHighlightRequest
): Promise<MarkdownCodeHighlightResponse> {
  const theme = requestTheme(request);
  const language = resolveFenceLanguageTag(
    request.language,
    lookupBundledLanguage
  );
  if (!language) return { requestId: request.requestId, type: "error" };
  try {
    const result = await codeToTokens(request.code, {
      lang: language,
      theme,
    });
    return {
      background: result.bg ?? "transparent",
      foreground: result.fg ?? "currentColor",
      lines: result.tokens.map((line) =>
        line.map((token) => ({
          ...(token.color ? { color: token.color } : {}),
          content: token.content,
          ...(token.fontStyle ? { fontStyle: token.fontStyle } : {}),
        }))
      ),
      requestId: request.requestId,
      type: "highlighted",
    };
  } catch {
    return { requestId: request.requestId, type: "error" };
  }
}

let queue = Promise.resolve();
self.onmessage = (event: MessageEvent<MarkdownCodeHighlightRequest>) => {
  const request = event.data;
  queue = queue.then(async () => {
    self.postMessage(await highlight(request));
  });
};
