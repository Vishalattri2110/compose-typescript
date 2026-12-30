/**
 * Markdown without a look: reading it, and showing it as real elements. The two are apart, so a page whose text is known in load() or while building
 * downloads only the second. Compose UI and Compose Material have a `Markdown` with their look in compose-typescript/ui/markdown and /material/markdown.
 */
export { parseMarkdown } from "./parse-markdown.ts";
export { rememberMarkdown, type RememberMarkdownOptions } from "./remember-markdown.ts";
export { headingsOf, type MarkdownHeadingInfo } from "./headings-of.ts";
export { textOf } from "./text-of.ts";
/** Names such as `&copy;`: those of HTML 4, which are the default, or all 2,125. */
export { commonEntities } from "./entities/common-entities.ts";
export { allEntities } from "./entities/all-entities.ts";
export { BasicMarkdown, type BasicMarkdownProps, type MarkdownContentProps } from "./content/basic-markdown.ts";
export type { MarkdownCells, MarkdownComponents, MarkdownModifiers } from "./content/markdown-parts.ts";
export { MARKDOWN_SCHEMES } from "./content/safe-addresses.ts";
/** For a design system that draws lists, tables, or code itself. */
export { tableNameOf } from "./content/block-content.ts";
export { directionOf } from "./content/text-direction.ts";
export { rememberSame } from "./content/markdown-look.ts";
export type * from "./nodes.ts";
