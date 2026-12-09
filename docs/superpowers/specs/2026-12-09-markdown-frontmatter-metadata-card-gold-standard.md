# Markdown YAML Frontmatter 元数据卡片 — 金标准

- 日期：2026-12-09
- 状态：生效
- 唯一权威细则：本文
- 范围：Files 插件 Markdown 预览中，文档首行 YAML frontmatter 的识别、展示、排除与源码映射。
- 不包含：TOML `+++` frontmatter、预览内编辑元数据、`AGENTS.md` 条目。

## 意图

Frontmatter 是文档属性，不是正文。它必须被识别成独立块、以静态元数据卡片展示全部顶层字段，并
完全退出正文语义（标题、大纲、搜索、评论、纯文本）；同时保留源码位置，继续参与 Git 色条、源码
跳转与阅读位置锚点。

改前：CommonMark 把首行 `---` 解析为 `thematicBreak`，其后的 YAML 行加闭合 `---` 解析为 setext
`h2`，于是出现一条通栏横线、一个装满 YAML 的巨大加粗标题、一个假大纲刻度、被污染的预览搜索命中、
盖在元数据上的评论铬，以及离谱的 heading slug。

## 一句话终态

文档首行 `---`…`---` 是 YAML frontmatter 时，预览顶部显示一张静态只读元数据卡片，列出全部顶层
字段；它不进大纲、不进预览搜索、没有评论铬，但保留源码 range，参与 Git 色条与 ⌥+双击跳转。

## 硬规则

1. **识别边界**：仅文档首行的 YAML `---`…`---` 识别为 frontmatter。TOML `+++` 不在范围；未闭合
   的起始 `---` 不识别（保持原有 thematic break 行为，不吞文档）；正文中间的分隔线不受影响。
   解析由 `remark-frontmatter`（`["yaml"]`）承担，不手写围栏扫描。已知取舍：首行分隔线若直到
   文档更后处才出现闭合线，`remark-frontmatter` 会按规范把整段捕获为 frontmatter；内容不是 YAML
   映射时走原始文本降级（保留原文，放弃该段的标题 / 搜索等正文语义）。
2. **全部字段展示**：按源码顺序展示全部顶层映射字段。标量直接文本；标量数组以 `, ` 连接为文本；
   嵌套映射 / 对象数组 / 任何非标量结构用紧凑 YAML（`lineWidth: 0`）放进 `<pre>`。标量按 YAML
   解析值展示（如 `1.10` → `1.1`、空值 → `null`），不保留源码拼写。键列与值列按整卡统一列宽对齐
   （键列 `fit-content(35%)`、值列占满剩余宽度），所有字段的 value 左侧对齐；键过长时在键列内换行。
   长值 `pre-wrap` + `overflow-wrap: anywhere`，换行而不截断，窄面板不横向溢出。
3. **降级不失败**：无效 YAML、非映射根（如顶层数组 / 标量）、原始块超过 `64 KiB` UTF-8 时，卡片内
   渲染原始 YAML `<pre>`（verbatim）；预览整体仍为 `parsed`，不得 parse-failed。空映射与空围栏
   （`{}`、`---\n---`）不渲染空壳；仅含 YAML 注释的 frontmatter 视为空，同样不渲染卡片。YAML 值
   一律作为文本节点渲染，禁止 `dangerouslySetInnerHTML`。
4. **退出正文语义**：不生成 heading / outline 刻度；不进预览搜索命中；不生成评论铬、评论指纹、
   excerpt；不进 `plainText`。搜索侧以「无 `frontmatter` case」为排除，评论侧以显式空文本 case 为
   排除，两处都是有意为之，不得被后来的「补全 switch」改回正文。
5. **保留源码映射**：IR 块携带源码 `range`（行 1..N、`startOffset = 0`），`sourceBlockProps` 只在
   卡片根展开一次。因此 Git 色条画在卡片上、⌥+双击跳回源码首行、阅读位置锚点继续成立；分页时
   frontmatter 是第 0 页首块，后续标题页码不受影响。
6. **静态只读卡片**：`<dl>` 结构，无标题、无按钮、无输入、无 tab 停靠点（`tabIndex`）。字号随阅读
   `--md-scale`（em 派生），颜色只用语义令牌（`var(--border)` / `var(--muted)` /
   `var(--muted-foreground)`），`color-mix` 只出现在 `prose.css`；禁止 hex / rgb / hsl / oklch、
   禁止 backdrop-filter / transform。
7. **渲染 diff 按块呈现**：frontmatter 变化在渲染 diff 中按「删除块 + 新增块」呈现，不并入相邻
   prose，不把元数据当正文段落合并。

## 明确不做

- TOML `+++` frontmatter（不引入 `remark-frontmatter` 的 toml 变体）。
- 预览内编辑 / 复制 / 折叠 / 展开元数据，字段筛选或排序。
- 给 `AGENTS.md` 新增章节（该文件 604 行只减棘轮）。
- 宿主级通用 YAML 服务或 `yaml` 泄漏进 renderer（解析只发生在 parse worker 路径）。

## 实施对照

| 关注点 | 落点 |
|--------|------|
| 围栏识别 | `parser.ts`：`.use(remarkFrontmatter, ["yaml"])`、`case "yaml"` |
| 字段归一 | `frontmatter/fields.ts`：`markdownFrontmatterDataFromYaml`、`MARKDOWN_FRONTMATTER_MAX_RAW_BYTES` |
| 源码预算 | `source-budget.ts`：`MARKDOWN_MAX_SOURCE_BYTES`、`markdownSourceFitsByteLimit`（主线程叶模块，`yaml` 不进启动 chunk） |
| IR 契约 | `ir.ts`：`MarkdownFrontmatterField`、`kind: "frontmatter"`、`parsed`、`raw` |
| 卡片 | `frontmatter/card.tsx` + `ir-renderer.tsx`：`case "frontmatter"` |
| 样式 | `prose.css`：`.md-frontmatter*`（`md-frontmatter` 前缀） |
| 纯文本 | `parser.ts` 过滤 `child.type !== "yaml"`；`comments/block-text.ts` 显式 `case "frontmatter": return "";` |
| 搜索 | `search.ts` 不新增 frontmatter case（缺席即排除） |
| 依赖 | `package.json` 精确锁定 `remark-frontmatter`（无 `^` / `~`） |

## 检查点

- `tests/unit/plugins/markdown/markdown-frontmatter-governance.test.ts`（本文与代码不变量）
- `tests/unit/plugins/markdown/markdown-frontmatter-parser.test.ts`（归一 + 解析 + 边界）
- `tests/unit/plugins/markdown/markdown-frontmatter-card.test.tsx`（卡片渲染 / 降级 / 转义 / 源码跳转）
- `tests/unit/plugins/markdown/markdown-prose-css.test.ts`（令牌 / 换行 / 无绘制特效）
- `tests/unit/plugins/markdown/markdown-runtime.test.ts`（分页 / 搜索排除）
- `tests/unit/plugins/files/markdown-comment-block-text.test.ts`（评论排除）
- `tests/unit/plugins/files/rendered-diff/model.test.ts`（删除 + 新增块）
