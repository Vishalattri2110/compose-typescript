import type { Content } from "../../runtime/composer.ts";
import type { ModifierChain } from "../../style/modifier.ts";
import type {
  MarkdownCode, MarkdownCodeSpan, MarkdownDivider, MarkdownHeading, MarkdownHtml, MarkdownImage, MarkdownInlineHtml, MarkdownItem, MarkdownLink, MarkdownList, MarkdownMark, MarkdownParagraph,
  MarkdownQuote, MarkdownTable,
} from "../nodes.ts";

/** What is in the cells of a table, for one that draws them itself. */
export interface MarkdownCells {
  /** The name of a column. */
  head: (column: number) => void;
  cell: (row: number, column: number) => void;
}

/**
 * Composables that take the place of an element. Each gets what was read, and most get what is inside of it as content:
 *
 *   components: { link: ({ href }, content) => Link({ href, newTab: true }, content), image: ({ src, alt }) => Figure(src, alt) }
 *
 * One that shows nothing leaves the element out: `html: () => {}`.
 */
export interface MarkdownComponents {
  /** Set its `id` on the element, or links to it lead nowhere. `level` already follows `headingLevel`. */
  heading?: (heading: MarkdownHeading, content: Content) => void;
  paragraph?: (paragraph: MarkdownParagraph, content: Content) => void;
  quote?: (quote: MarkdownQuote, content: Content) => void;
  /** The content are its items, each a `<li>`. */
  list?: (list: MarkdownList, content: Content) => void;
  /** Goes into a list, so it has to be a `<li>`. */
  item?: (item: MarkdownItem, content: Content) => void;
  /** The box of a task, without its text, which is around it as a `<label>`. */
  checkbox?: (item: MarkdownItem) => void;
  code?: (code: MarkdownCode) => void;
  table?: (table: MarkdownTable, cells: MarkdownCells) => void;
  divider?: (divider: MarkdownDivider) => void;
  /** A block of HTML in the text. By default it is shown as it was written. */
  html?: (html: MarkdownHtml) => void;
  /** Only for addresses that are allowed, see `schemes`. The content of others is there without a link. */
  link?: (link: MarkdownLink, content: Content) => void;
  /** Only for addresses that are allowed. The text of others is there instead of the picture. */
  image?: (image: MarkdownImage) => void;
  codeSpan?: (code: MarkdownCodeSpan) => void;
  emphasis?: (mark: MarkdownMark, content: Content) => void;
  strong?: (mark: MarkdownMark, content: Content) => void;
  strike?: (mark: MarkdownMark, content: Content) => void;
  underline?: (mark: MarkdownMark, content: Content) => void;
  inlineHtml?: (html: MarkdownInlineHtml) => void;
}

type Part<Node> = ModifierChain | ((node: Node) => ModifierChain);
/** The look of the elements that are not replaced. A function gets what was read, such as the level of a heading. */
export interface MarkdownModifiers {
  heading?: Part<MarkdownHeading>;
  paragraph?: Part<MarkdownParagraph>;
  quote?: Part<MarkdownQuote>;
  list?: Part<MarkdownList>;
  item?: Part<MarkdownItem>;
  /** Around the box and the text of a task. */
  task?: Part<MarkdownItem>;
  checkbox?: Part<MarkdownItem>;
  code?: Part<MarkdownCode>;
  /** Around a table. It scrolls where there is no room for it. */
  tableFrame?: Part<MarkdownTable>;
  table?: Part<MarkdownTable>;
  headCell?: Part<MarkdownTable>;
  cell?: Part<MarkdownTable>;
  divider?: Part<MarkdownDivider>;
  html?: Part<MarkdownHtml>;
  link?: Part<MarkdownLink>;
  image?: Part<MarkdownImage>;
  codeSpan?: Part<MarkdownCodeSpan>;
  inlineHtml?: Part<MarkdownInlineHtml>;
}
