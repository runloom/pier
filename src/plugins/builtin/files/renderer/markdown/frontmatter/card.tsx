import type { MarkdownBlock } from "../ir.ts";
import { sourceBlockProps } from "../ir-render-helpers.ts";

type FrontmatterBlock = Extract<MarkdownBlock, { kind: "frontmatter" }>;

/**
 * Stable React keys. YAML keeps typed keys distinct while `String()` collapses
 * them (`1:` and `"1":` both display as "1"), so repeats get a suffix instead
 * of falling back to array indexes.
 */
function keyedFields(
  fields: FrontmatterBlock["fields"]
): { field: FrontmatterBlock["fields"][number]; key: string }[] {
  const seen = new Map<string, number>();
  return fields.map((field) => {
    const count = seen.get(field.key) ?? 0;
    seen.set(field.key, count + 1);
    return { field, key: count === 0 ? field.key : `${field.key}#${count}` };
  });
}

interface MarkdownFrontmatterContext {
  onJumpToSource?: ((offset: number) => void) | undefined;
}

export function MarkdownFrontmatterCard({
  block,
  context,
}: {
  block: FrontmatterBlock;
  context: MarkdownFrontmatterContext;
}) {
  if (!block.parsed) {
    if (block.raw.trim().length === 0) {
      return null;
    }
    return (
      <div
        {...sourceBlockProps(block.range, context, {
          className: "md-frontmatter",
        })}
      >
        <pre className="md-frontmatter-raw">{block.raw}</pre>
      </div>
    );
  }
  if (block.fields.length === 0) {
    return null;
  }
  return (
    <div
      {...sourceBlockProps(block.range, context, {
        className: "md-frontmatter",
      })}
    >
      <dl className="md-frontmatter-list">
        {keyedFields(block.fields).map(({ field, key }) => (
          <div className="md-frontmatter-field" key={key}>
            <dt className="md-frontmatter-key">{field.key}</dt>
            <dd className="md-frontmatter-value">
              {field.format === "yaml" ? (
                <pre className="md-frontmatter-yaml">{field.value}</pre>
              ) : (
                field.value
              )}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
