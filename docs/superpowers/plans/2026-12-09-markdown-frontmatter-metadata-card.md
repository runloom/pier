# Markdown YAML Frontmatter Metadata Card — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** YAML frontmatter at the start of a Markdown file renders as a static metadata card showing all top-level fields, instead of today's stray `<hr>` + giant setext `<h2>` that pollutes the outline, search, comments, and anchors.

**Architecture:** Add `remark-frontmatter` to the parse-worker plugin chain, normalize the mdast `yaml` node with the existing `yaml@2.9.0` into a new IR block `frontmatter` (`fields`, `raw`, `parsed`, `range`), and render it with a dedicated card. The block is page 0's first block, spreads `sourceBlockProps` for git bars/anchors, but is explicitly excluded from headings, preview search, and comment chrome.

**Tech Stack:** Electron 43, React 19, TypeScript 6 strict, remark/unified 11, `yaml@2.9.0`, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-09-markdown-frontmatter-metadata-card-gold-standard.md` (created in Task 5)

## Context

The Files plugin preview parser (`src/plugins/builtin/files/renderer/markdown/parser.ts:388-392`) has no frontmatter plugin. CommonMark parses a leading `---` as `thematicBreak` and the following YAML lines + closing `---` as a setext H2. For `SKILL.md` lines 1-4 this produced: a full-width rule, a 1.4em bold heading containing raw YAML, a bogus first outline tick (scroll-spy active on load), polluted search matches, a comment gutter on the metadata, and a monstrous heading slug/anchor.

The user selected a **metadata card showing all top-level fields** (not hiding, not a raw code block). TOML `+++` stays out of scope. Branch `feat/markdown-frontmatter-card` is already created from `main`.

## Global Constraints

- **Dependency:** add `remark-frontmatter` to `dependencies` pinned exactly (repo policy `$pin-policy`: `pnpm add -E remark-frontmatter@5.0.0`); commit the updated `pnpm-lock.yaml`. `yaml@2.9.0` is already a dependency. No other dependency changes.
- **Worker safety:** all YAML parsing happens in `parser.ts`'s worker path; IR must stay structured-clone safe (strings/booleans/plain arrays only). Renderer never imports `yaml`.
- **File size:** hard cap 500 lines. `parser.ts` is 464, `ir-renderer.tsx` 488 — keep additions minimal; put new logic/components in `markdown/frontmatter/`.
- **Dir density:** `markdown/` has 39 direct source files (cap 40). New files go in a new `markdown/frontmatter/` subdirectory; no direct filenames starting with `markdown-` there.
- **IR version:** keep `MARKDOWN_IR_VERSION = 1`; the IR is in-process, never persisted, and the change is an additive union member.
- **AGENTS.md:** do not modify. `tests/unit/docs/agents-index-governance.test.ts` caps it at 604 lines and says "Only decreases"; a new §03 section would require trimming unrelated lines. The spec + governance test are the checkpoints.
- **Colors / chrome:** semantic tokens only (`var(--border)`, `var(--muted)`, `var(--muted-foreground)`); `color-mix` only inside `prose.css` (already allowlisted); no hex/rgb/hsl/oklch, no backdrop/transform, no `tabIndex`, no interactive elements.
- **Copy:** no new user-visible strings, no card title, no locale changes. YAML keys/values are document content rendered as text, never HTML (`dangerouslySetInnerHTML` forbidden).
- **Git:** repo default is read-only. Do **not** commit unless the user explicitly asks. At each task end, report `git diff --stat` plus a proposed Conventional Commit message and wait for confirmation. Never `git add .` / `reset` / `rebase` / `--amend` / force-push.
- **Offsets are load-bearing:** never rewrite the source before parsing; remark-frontmatter preserves original mdast positions, so comments, git bars, source jump, and reading anchors keep working.

## Review Focus

These are the input classes most likely to bite a user; each gets a test in its owning task.

1. Unterminated frontmatter (`---` with no closing fence): stays literal today (rule + setext H2). Pin as an explicit non-goal; do not swallow the document.
2. A document that starts with a thematic break and later another `---`: canonical remark-frontmatter treats the span as metadata even if it is not YAML. Raw fallback preserves the text; pin the behavior.
3. Invalid YAML / non-mapping root / oversized (>64 KiB UTF-8) frontmatter: card falls back to raw `<pre>`, preview never becomes `parse-failed`.
4. Prototype-polluting keys (`__proto__`): rendered as a normal key; `({}).polluted === undefined`.
5. CRLF sources: line numbers and offsets stay correct; scalar line breaks may normalize to `\n`.
6. Metadata-only search needles: zero preview-search matches; no outline entry; no comment chrome.
7. Empty or comment-only frontmatter: no empty card shell; body still renders.
8. Reading scale / paper appearance: card uses em-based type and semantic tokens; verify light/dark and font scale in the real app.
9. Frontmatter changes: git bars paint over the card; rendered diff shows deleted+added metadata blocks (not merged prose).

---

## Files

**Create**

- `src/plugins/builtin/files/renderer/markdown/frontmatter/fields.ts` — worker-safe YAML → field normalization.
- `src/plugins/builtin/files/renderer/markdown/frontmatter/card.tsx` — React `<dl>` card + raw fallback.
- `tests/unit/plugins/markdown/markdown-frontmatter-parser.test.ts` — normalizer + parser.
- `tests/unit/plugins/markdown/markdown-frontmatter-card.test.tsx` — renderer integration.
- `tests/unit/plugins/markdown/markdown-frontmatter-governance.test.ts` — spec/code invariants.
- `docs/superpowers/specs/2026-12-09-markdown-frontmatter-metadata-card-gold-standard.md`.

**Modify**

- `src/plugins/builtin/files/renderer/markdown/ir.ts` — new field interface + block union member.
- `src/plugins/builtin/files/renderer/markdown/parser.ts` — plugin, `case "yaml"`, `plainText` filter.
- `src/plugins/builtin/files/renderer/markdown/ir-renderer.tsx` — `case "frontmatter"`.
- `src/plugins/builtin/files/renderer/markdown/prose.css` — `.md-frontmatter*` styles.
- `src/plugins/builtin/files/renderer/markdown/comments/block-text.ts` — explicit empty text case.
- `tests/unit/plugins/markdown/markdown-prose-css.test.ts` — style assertions.
- `tests/unit/plugins/markdown/markdown-runtime.test.ts` — pagination first-block test.
- `tests/unit/plugins/files/markdown-comment-block-text.test.ts` — comment exclusion.
- `tests/unit/plugins/files/rendered-diff/model.test.ts` — delete+add metadata test.
- `package.json`, `pnpm-lock.yaml` — dependency.

**Do not modify:** `search.ts` (absence of a case is the exclusion), `pagination-view.tsx` (page 0 already forced), `preview.tsx`, git-bar code, locale files, `AGENTS.md`.

---

### Task 1: Normalizer + IR contract

**Files:**
- Create: `src/plugins/builtin/files/renderer/markdown/frontmatter/fields.ts`
- Modify: `src/plugins/builtin/files/renderer/markdown/ir.ts`
- Test: `tests/unit/plugins/markdown/markdown-frontmatter-parser.test.ts`

**Interfaces (produces):**
```ts
export interface MarkdownFrontmatterField {
  format: "text" | "yaml";
  key: string;
  value: string;
}
export interface MarkdownFrontmatterData {
  fields: MarkdownFrontmatterField[];
  parsed: boolean;
}
export const MARKDOWN_FRONTMATTER_MAX_RAW_BYTES = 64 * 1024;
export function markdownFrontmatterDataFromYaml(raw: string): MarkdownFrontmatterData;
```
`MarkdownBlock` gains:
```ts
| (MarkdownNodeBase & {
    fields: MarkdownFrontmatterField[];
    kind: "frontmatter";
    parsed: boolean;
    raw: string;
  })
```

- [ ] **Step 1: Write failing normalizer tests**

Cases (each calls `markdownFrontmatterDataFromYaml`):
- `"title: Hello\ncount: 42\nenabled: true\nlimit: null\ntags: [alpha, beta]"` → `parsed: true`, fields exactly `[title/Hello/text, count/42/text, enabled/true/text, limit/null/text, tags/"alpha, beta"/text]`.
- Nested map: `"nested:\n  x: 1\n  list: [2, 3]"` → one field `nested`, `format: "yaml"`, value `"x: 1\nlist:\n  - 2\n  - 3"`.
- Array of maps: `"objects:\n  - name: one"` → `format: "yaml"`, value `"- name: one"`.
- Block scalar: `"lines: |\n  one\n  two"` → value contains `"one\ntwo"`, `format: "text"`.
- Numeric-like key order: `"2: b\n1: a"` → keys `["2","1"]`.
- `"__proto__: polluted"` → field key `"__proto__"`, and `({}).polluted` is `undefined`.
- Empty raw `""` and `"{}"` → `parsed: true`, `fields: []`.
- Invalid `"title: [unclosed"` → `parsed: false`, `fields: []`.
- Non-mapping `"- a\n- b"` and `"hello"` → `parsed: false`.
- Oversize: ASCII raw of exactly 65,536 bytes parses (`"k: " + "a".repeat(65_533)`); 65,537 bytes (`... + one more "a"`) → `parsed: false`; `"k: " + "界".repeat(22_000)` (66,003 UTF-8 bytes) → `parsed: false`.
- `JSON.parse(JSON.stringify(data))` deep-equals `data` (structured-clone safety).

Run: `pnpm exec vitest run tests/unit/plugins/markdown/markdown-frontmatter-parser.test.ts`
Expected: FAIL — module/exports missing.

- [ ] **Step 2: Implement `fields.ts`**

Import `{ parse, stringify } from "yaml"`. Parse with `{ mapAsMap: true, maxAliasCount: 100, logLevel: "silent" }`. Root must be a `Map` else `{ fields: [], parsed: false }`. Iterate the Map in source order, converting keys with `String(key)`. Formatting:
- scalar (`null`, string, number, boolean, bigint) → `String(value)`, `text`;
- array whose elements are all scalar → join `", "`, `text`;
- array containing Map/array/object, or Map/object value → `stringify(value, { lineWidth: 0 }).trimEnd()`, `yaml`;
- any thrown error, or UTF-8 byte length > `MARKDOWN_FRONTMATTER_MAX_RAW_BYTES` → `{ fields: [], parsed: false }`.

Use a small code-point byte-count loop; do not import `parser.ts` (cycle). Never throw.

- [ ] **Step 3: Add the IR types**

Add `MarkdownFrontmatterField` above the `MarkdownBlock` union and the union member before `unsupported`. Update nothing else in `ir.ts`.

- [ ] **Step 4: Run tests**

Run the same command. Expected: PASS. Also run `pnpm typecheck:host`.

- [ ] **Step 5: Report (no commit)**

Show `git diff --stat` and propose: `feat(files): normalize YAML frontmatter into IR fields`. Wait for user confirmation before committing.

---

### Task 2: Parser integration

**Files:**
- Modify: `src/plugins/builtin/files/renderer/markdown/parser.ts`
- Modify: `package.json`, `pnpm-lock.yaml`
- Test: same file as Task 1 (add parser cases)

**Interfaces (consumes):** `markdownFrontmatterDataFromYaml`, `MarkdownBlock` union.

- [ ] **Step 1: Add failing parser tests**

Use `parseMarkdownToIr` and `parseMarkdownRequest`:
- Canonical file:
```ts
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
```
Expect `blocks[0]` `kind: "frontmatter"`, `parsed: true`, `raw: "title: Hello\ndraft: false\ntags:\n  - alpha\n  - beta"`, fields as in Task 1; `range.startLine === 1`, `range.startOffset === 0`, `range.endLine === 7`, `range.endOffset === source.indexOf("---", 3) + 3`; `blocks[1]` is heading `{depth: 1, id: "body", range.startLine: 9}`; `headings` contains only `body`; `plainText === "Body"`; `sourceLength === source.length`.
- YAML value resembling a heading (`title: "# Not a heading"`) adds a field, not a heading; a real `# Real` heading still appears.
- Invalid YAML: `"---\ntitle: [unclosed\n---\nBody"` → one frontmatter block with `parsed: false`, `raw: "title: [unclosed"`, and `parseMarkdownRequest(...).type === "parsed"`.
- Non-mapping root: `"---\n- a\n- b\n---\nBody"` → `parsed: false`, raw preserved.
- Empty forms: `"---\n---\nBody"` → `parsed` false/true with no fields (pin observed), body paragraph; `"---\n{}\n---\nBody"` → `parsed: true`, `fields: []`.
- CRLF: `"---\r\ntitle: Hello\r\n---\r\n\r\nBody"` → `range.endLine === 3`, `startOffset === 0`, no heading; scalar value `"Hello"`.
- Thematic-break regression: `"Before\n\n---\n\nAfter"` still yields `paragraph, thematicBreak, paragraph`; the break starts line 3. `"---\nnot frontmatter"` starts with `thematicBreak`, no frontmatter block.
- TOML: `"+++\ntitle = \"x\"\n+++\nBody"` has no frontmatter block.
- Leading rule + later rule: `"---\nintro\n\nmore\n---\n\n# Body"` → a frontmatter block with `parsed: false` and raw fallback (canonical capture behavior), plus the `Body` heading.
- Oversize integration: a >64 KiB raw frontmatter still returns `type: "parsed"` with a frontmatter block (`parsed: false`).

Run the test file. Expected: FAIL.

- [ ] **Step 2: Add dependency**

Run `pnpm add -E remark-frontmatter@5.0.0` (writes exact version + lockfile). Verify `pnpm install --frozen-lockfile` succeeds.

- [ ] **Step 3: Wire the parser**

- `import remarkFrontmatter from "remark-frontmatter";`
- `import { markdownFrontmatterDataFromYaml } from "./frontmatter/fields.ts";`
- Chain: `.use(remarkParse).use(remarkGfm).use(remarkMath).use(remarkDirective).use(remarkFrontmatter, ["yaml"])`.
- In `blockToIr`, add before `thematicBreak`:
```ts
case "yaml":
  return [{
    ...markdownFrontmatterDataFromYaml(node.value),
    kind: "frontmatter",
    range: sourceRange(node.position),
    raw: node.value,
  }];
```
- Replace `plainText: mdastToString(tree)` with:
```ts
plainText: mdastToString({
  ...tree,
  children: tree.children.filter((child) => child.type !== "yaml"),
}),
```
Do not push a heading summary; do not alter offsets.

- [ ] **Step 4: Run parser tests**

Run the new test file plus `tests/unit/plugins/markdown/markdown-ir-parser.test.ts`. Expected: PASS.

- [ ] **Step 5: Report (no commit)**

Propose: `feat(files): parse YAML frontmatter as an IR block`.

---

### Task 3: Card component and prose styles

**Files:**
- Create: `src/plugins/builtin/files/renderer/markdown/frontmatter/card.tsx`
- Modify: `src/plugins/builtin/files/renderer/markdown/ir-renderer.tsx`
- Modify: `src/plugins/builtin/files/renderer/markdown/prose.css`
- Test: `tests/unit/plugins/markdown/markdown-frontmatter-card.test.tsx`, `tests/unit/plugins/markdown/markdown-prose-css.test.ts`

**Interfaces (produces):**
```tsx
export function MarkdownFrontmatterCard({ block, context }: {
  block: Extract<MarkdownBlock, { kind: "frontmatter" }>;
  context: { onJumpToSource?: ((offset: number) => void) | undefined };
}): ReactNode;
```
Renderer case:
```tsx
case "frontmatter":
  return <MarkdownFrontmatterCard block={block} context={context} />;
```

- [ ] **Step 1: Write failing card tests**

Render with `parseMarkdownToIr` + `renderMarkdownBlock` (or `MarkdownPreview` with the existing `immediateRuntime()` pattern):
- All-field fixture (frontmatter lines 1-6, `# Body` after): root `.md-frontmatter` exists with `data-source-line="1"`, `data-source-end-line="6"`, `data-source-offset="0"`; `dt.md-frontmatter-key` texts equal the keys in order; `pre.md-frontmatter-yaml` contains `"x: 1"`; no `h2` whose text contains `name:`; no `button, a, input, textarea, select, [tabindex]` descendants.
- Raw fallback: invalid YAML renders `pre.md-frontmatter-raw` with the verbatim raw text, no `dt`, and the body still renders.
- Empty mapping: `{}` and empty frontmatter render no `.md-frontmatter`; body renders.
- Escaping: a value `<img src=x onerror=alert(1)>` renders as text; no `img` element.
- Alt+double-click on the card calls `onJumpToSource(0)`; plain double-click does not.

Run: `pnpm exec vitest run tests/unit/plugins/markdown/markdown-frontmatter-card.test.tsx`; expected FAIL.

- [ ] **Step 2: Write failing CSS assertions**

In `markdown-prose-css.test.ts` using `ruleBody`:
- `.md-frontmatter {` contains `margin-block: 0 var(--md-space-3)`, `padding: 0.7em 0.85em`, `font-size: 0.9375em`, `border: 1px solid var(--border)`, `border-radius: 0.375rem`, `color-mix(in oklab, var(--muted)`.
- `.md-frontmatter-value` contains `white-space: pre-wrap` and `overflow-wrap: anywhere`.
- `.md-frontmatter-key` contains `color: var(--muted-foreground)`.
- `.md-frontmatter-yaml` contains `ui-monospace` and `white-space: pre-wrap`.
- Those rule bodies contain no `#` hex, `rgb(`, `position: absolute`, `backdrop-filter`, or `transform:`.

- [ ] **Step 3: Implement the card**

- No `parsed` fields (`parsed: false`): if `raw.trim()` is non-empty render the `sourceBlockProps` root div with `<pre className="md-frontmatter-raw">`; otherwise return `null`.
- `parsed: true` with no fields: return `null`.
- Otherwise root `<div {...sourceBlockProps(block.range, context, { className: "md-frontmatter" })}>` containing `<dl className="md-frontmatter-list">`; each field is `<div className="md-frontmatter-field" key={`${index}:${field.key}`}>` with `<dt className="md-frontmatter-key">{field.key}</dt>` and `<dd className="md-frontmatter-value">`; `format === "yaml"` → `<pre className="md-frontmatter-yaml">{field.value}</pre>`, `text` → `{field.value}` directly.
- Spread `sourceBlockProps` exactly once on the root; no nested `data-source-*`.
- No `@pier/ui/card`, no labels, no buttons, no `dangerouslySetInnerHTML`.

- [ ] **Step 4: Add the renderer case and styles**

Append the CSS from the block above to `prose.css` (scoped to `[data-slot="markdown-prose"]`). Add the import and 2-line case to `ir-renderer.tsx`; keep it under 500 lines.

- [ ] **Step 5: Run tests**

Run the card test, CSS test, and `tests/unit/plugins/markdown/markdown-preview.test.tsx`. Expected: PASS, including the existing mid-document `---` thematic-break test.

- [ ] **Step 6: Report (no commit)**

Propose: `feat(files): render frontmatter metadata card in Markdown preview`.

---

### Task 4: Exclusions, pagination, rendered diff

**Files:**
- Modify: `src/plugins/builtin/files/renderer/markdown/comments/block-text.ts`
- Test: `tests/unit/plugins/files/markdown-comment-block-text.test.ts`, `tests/unit/plugins/markdown/markdown-runtime.test.ts`, `tests/unit/plugins/files/rendered-diff/model.test.ts`, `tests/unit/plugins/markdown/markdown-frontmatter-parser.test.ts` (search function)

- [ ] **Step 1: Write failing tests**

- Comments: build a frontmatter block with fields/raw; `markdownBlockPlainText(block) === ""`; `markdownDocumentBlockTexts([block])` excludes it; `contentHashForBlock(block) === null`; `buildMarkdownCommentTarget(...)` returns `null`.
- Pagination: parse `"---\ntitle: X\n---\n\n# Body\n\npara"` and paginate with `{ maxBlocks: 1 }`; `pages[0].blocks[0].kind === "frontmatter"` with `range.startOffset === 0`; flattened pages deep-equal `document.blocks`; `pageByHeadingId.body > 0`.
- Rendered diff: `model("---\ntitle: Old\n---\n\nBody\n", "---\ntitle: New\n---\n\nBody\n")` yields `["deleted","frontmatter"]` then `["added","frontmatter"]` (metadata never merges as prose).
- Search: paginate the canonical fixture and assert `findMarkdownSearchMatches(pagination, "Hello")` (a frontmatter-only value) is `[]`, while a body needle returns one match.

Run the four files. Expected: comment test FAIL (default may already pass only if the kind isn't handled; the explicit case makes it intentional), others PASS or pin current behavior.

- [ ] **Step 2: Add the explicit comment case**

In `markdownBlockPlainText`, add `case "frontmatter": return "";`. Do not touch `search.ts`; its default is the exclusion.

- [ ] **Step 3: Run the tests**

Expected: PASS. `pnpm typecheck:host`.

- [ ] **Step 4: Report (no commit)**

Propose: `test(files): lock frontmatter search, comment, pagination, and diff exclusions`.

---

### Task 5: Spec and governance checkpoint

**Files:**
- Create: `docs/superpowers/specs/2026-12-09-markdown-frontmatter-metadata-card-gold-standard.md`
- Create: `tests/unit/plugins/markdown/markdown-frontmatter-governance.test.ts`
- Create (repo convention): `docs/superpowers/plans/2026-12-09-markdown-frontmatter-metadata-card.md` — copy this plan there after approval.

Gold standard content (Chinese, matching the corpus):
- 日期 / 状态 / 唯一权威细则.
- 意图: frontmatter is metadata, never body.
- Hard rules:
  1. 仅文档首行的 YAML `---`…`---` 识别为 frontmatter；TOML `+++` 不在范围；未闭合不识别。
  2. 全部顶层映射字段按源顺序展示；标量文本、标量数组逗号连接、嵌套结构紧凑 YAML；长值换行不截断。
  3. 无效 YAML / 非映射根 / >64 KiB 原始文本降级为卡片内原始 YAML `<pre>`；预览不得整体 parse-failed；空映射不显示空壳。
  4. 不生成 heading / outline / 预览搜索命中 / 评论铬 / 评论指纹；不进入 `plainText`。
  5. 保持源码 range（行 1..N），参与 Git 色条、源码双击跳转与阅读位置锚点；分页位于第 0 页首块。
  6. 卡片为静态只读 `<dl>`；字号随阅读 `--md-scale`；只用语义色令牌；无标题、无按钮、无 tab 停靠点。
  7. 渲染 diff 中 frontmatter 变化按删除 + 新增块呈现，不并入 prose。
- 明确不做: TOML、预览内编辑元数据、折叠/展开、复制按钮、字段筛选、AGENTS.md 条目（604 行只减棘轮）。
- 检查点: `tests/unit/plugins/markdown/markdown-frontmatter-governance.test.ts`、parser/card/css/runtime/comment/diff tests.

Governance test assertions:
- Spec file exists and contains `frontmatter`, `remark-frontmatter`, `64 KiB`, `md-frontmatter`.
- `parser.ts` contains `remarkFrontmatter`, `case "yaml"`, `child.type !== "yaml"`.
- `ir.ts` contains `MarkdownFrontmatterField`, `kind: "frontmatter"`, `parsed`.
- `ir-renderer.tsx` contains `case "frontmatter"` and `"md-frontmatter"`.
- `search.ts` contains no `"frontmatter"` case.
- `comments/block-text.ts` contains `case "frontmatter":` followed by `return "";`.
- `package.json` pins `remark-frontmatter` to an exact semver (no `^`/`~`).
- `card.tsx` has no `@pier/ui/card` import and no `dangerouslySetInnerHTML`.

Run: governance test (FAIL before the spec) → write the spec → PASS; plus `pnpm exec vitest run tests/unit/docs/agents-index-governance.test.ts`.

- [ ] **Step 1: Write the governance test (failing)**
- [ ] **Step 2: Write the spec and copy the plan into `docs/superpowers/plans/`**
- [ ] **Step 3: Run the governance + AGENTS tests; expected PASS**
- [ ] **Step 4: Report (no commit)**

Propose: `docs(files): add frontmatter metadata card gold standard and governance`.

---

### Task 6: Full verification

- [ ] **Step 1: Automated gates**

```bash
pnpm exec vitest run tests/unit/plugins/markdown tests/unit/plugins/files/markdown-comment-block-text.test.ts tests/unit/plugins/files/rendered-diff/model.test.ts
pnpm typecheck
pnpm lint
pnpm check:file-size
pnpm check:dir-density
pnpm depcruise
pnpm install --frozen-lockfile
pnpm test:unit
```
Expected: all pass; `parser.ts` < 500, `ir-renderer.tsx` < 500, `markdown/` direct files = 39, new subdir files counted separately.

- [ ] **Step 2: Real-app UI verification (required by AGENTS §06)**

Run `pnpm dev`; open `/Users/sheep/Xyz/seyl_0.0.1.worktree/feat-t0-gpu/.agents/skills/seyl-review-technical-design/SKILL.md` in the Files preview. Capture before/after screenshots and verify:
- Card at top with `name` / `description` rows; description wraps fully; no stray `<hr>`, no giant bold YAML.
- Outline rail has no metadata tick; scroll-spy does not start on metadata.
- Preview search for `seyl-review-technical-design` returns zero matches; a body word still matches.
- No comment gutter icon on the card (hover the left edge); the first body block still has one.
- Reading font scale +/- changes card text; light/dark/paper readability intact (semantic tokens).
- Narrow panel: long description and nested YAML wrap, no horizontal overflow.
- `⌥+双击` the card jumps to source lines 1-4; editing frontmatter shows a git bar over the card; switching preview ↔ source at the top restores position.
- Invalid YAML fixture shows the raw fallback card; TOML `+++` and mid-document `---` are unchanged.

- [ ] **Step 3: Final report (no commit unless asked)**

Summarize tests, screenshots, and `git diff --stat`; propose one Conventional Commit for the whole change. Wait for explicit confirmation before committing/pushing.

---

## Self-Review

- Spec coverage: parse recognition, all-field card, fallbacks, exclusions, source mapping, pagination, diff, styles, dependency pin, and governance each map to a task.
- No task modifies `search.ts`, `pagination-view.tsx`, `preview.tsx`, locales, or `AGENTS.md`.
- Types are consistent across tasks: `MarkdownFrontmatterField` / `MarkdownFrontmatterData` / `markdownFrontmatterDataFromYaml` / `parsed` are used unchanged in parser, card, and tests.
- The plan avoids committing without user approval, per repo security rules.
