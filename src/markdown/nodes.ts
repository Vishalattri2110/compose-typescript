/**
 * What a text in Markdown is read into. All of it is plain data that survives JSON, so load() can return it. What a node does not have is left out.
 */
export interface MarkdownText {
  type: "text";
  /** Entities are decoded. A line break in the source is a "\n", which a page shows as a space. */
  text: string;
}
export interface MarkdownMark {
  /** "underline" never comes from a text in Markdown, which has no sign for it. The text of an editor has it. */
  type: "emphasis" | "strong" | "strike" | "underline";
  children: MarkdownInline[];
}
export interface MarkdownCodeSpan {
  type: "codeSpan";
  text: string;
}
export interface MarkdownLink {
  type: "link";
  /** As it was written, with entities decoded. It can be any address, also `javascript:`. BasicMarkdown checks it. */
  href: string;
  title?: string;
  children: MarkdownInline[];
}
export interface MarkdownImage {
  type: "image";
  /** As it was written, see `href` of a link. */
  src: string;
  /** What stands for the picture. Empty when it says nothing. */
  alt: string;
  title?: string;
  /** In pixels. Markdown cannot say it, but the text of an editor can. */
  width?: number;
  height?: number;
}
export interface MarkdownLineBreak {
  type: "lineBreak";
}
/** HTML in the text, as it was written. It is never part of the page. */
export interface MarkdownInlineHtml {
  type: "inlineHtml";
  text: string;
}
export type MarkdownInline = MarkdownText | MarkdownMark | MarkdownCodeSpan | MarkdownLink | MarkdownImage | MarkdownLineBreak | MarkdownInlineHtml;

export interface MarkdownParagraph {
  type: "paragraph";
  children: MarkdownInline[];
}
export interface MarkdownHeading {
  type: "heading";
  level: 1 | 2 | 3 | 4 | 5 | 6;
  /** Made from its text, and only once in the document. */
  id: string;
  children: MarkdownInline[];
}
export interface MarkdownQuote {
  type: "quote";
  children: MarkdownBlock[];
}
export interface MarkdownItem {
  type: "item";
  /** Only for the items of a task list, `- [x] Done`. */
  isChecked?: boolean;
  children: MarkdownBlock[];
}
export interface MarkdownList {
  type: "list";
  isOrdered: boolean;
  /** The first number, when that is not 1. */
  start?: number;
  /** There are empty lines between the items, so each has paragraphs. */
  isLoose: boolean;
  items: MarkdownItem[];
}
export interface MarkdownCode {
  type: "code";
  text: string;
  /** The first word after the three backticks, such as "ts". */
  language?: string;
  /** What follows that word, such as the name of a file. */
  meta?: string;
}
export interface MarkdownHtml {
  type: "html";
  text: string;
}
export interface MarkdownDivider {
  type: "divider";
}
/** Undefined becomes null in JSON, so it is null from the beginning. */
export type MarkdownAlign = "start" | "center" | "end" | null;
export interface MarkdownTable {
  type: "table";
  /** One for each column. `:--` is the start of the line, `--:` its end. */
  align: MarkdownAlign[];
  /** The names of the columns. */
  head: MarkdownInline[][];
  /** Each row has as many cells as the head. */
  rows: MarkdownInline[][][];
}
export type MarkdownBlock = MarkdownParagraph | MarkdownHeading | MarkdownQuote | MarkdownList | MarkdownCode | MarkdownHtml | MarkdownDivider | MarkdownTable;
export type MarkdownNode = MarkdownBlock | MarkdownItem | MarkdownInline;

/** What was reached, see MarkdownLimits. Only "length" leaves something out. The others show the rest as plain text. */
export type MarkdownLimit = "length" | "depth" | "cells" | "references" | "nodes";

export interface MarkdownDocument {
  type: "document";
  children: MarkdownBlock[];
  /** Only there when the text was too much, see MarkdownLimits. */
  limited?: MarkdownLimit[];
}

/** So a text from a stranger cannot keep the server busy, or fill the page. */
export interface MarkdownLimits {
  /** Letters that are read. The rest is left out. Default: 200,000 */
  maxLength?: number;
  /** Quotes and lists inside of each other, and marks such as bold inside of each other. Default: 100 */
  maxDepth?: number;
  /** Cells of all tables together. A table with 5,000 columns has as many cells in each short row. Default: 50,000 */
  maxCells?: number;
  /** Letters of all addresses and titles that come from definitions, which a short `[a]` can repeat many times. Default: 200,000 */
  maxReferenceLength?: number;
  /**
   * Everything that the text becomes: paragraphs, items, cells, and every part of a text such as a link or a word in bold. What is made of many elements
   * counts for more: a block of code for 20, and a table, each of its columns, and a task for 10. The rest of the text is then one plain paragraph.
   * Default: 50,000, four times as much as an article of 100,000 letters has
   */
  maxNodes?: number;
}
/** The characters of an entity, for its name without the `&` and the `;`. */
export type EntityLookup = (name: string) => string | undefined;
export interface MarkdownOptions extends MarkdownLimits {
  /** Which names such as `&copy;` are known. Default: `commonEntities`, those of HTML 4. `allEntities` has all 2,125. Others stay as they were written. */
  entities?: EntityLookup;
  /** Addresses without `<` and `>` become links, such as https://example.com, www.example.com, and me@example.com. Default: true, as on GitHub. CommonMark has no such rule. */
  linksAddresses?: boolean;
  /** Goes before the id of every heading. For two texts on one page, and for texts from strangers, whose headings could otherwise take an id of the page. */
  idPrefix?: string;
}
