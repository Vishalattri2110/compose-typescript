import type { MarkdownBlock, MarkdownDocument, MarkdownHeading } from "./nodes.ts";
import { textOf } from "./text-of.ts";

export interface MarkdownHeadingInfo {
  /** For a link: `Link({ href: "#" + id }, ...)`. */
  id: string;
  level: MarkdownHeading["level"];
  text: string;
}
const headingsIn = (blocks: readonly MarkdownBlock[]): MarkdownHeadingInfo[] => blocks.flatMap((block) => {
  if (block.type === "heading") return [{ id: block.id, level: block.level, text: textOf(block.children) }];
  if (block.type === "quote") return headingsIn(block.children);
  return block.type === "list" ? block.items.flatMap(({ children }) => headingsIn(children)) : [];
});
/** The headings in their order, for a table of contents. */
export const headingsOf = ({ children }: MarkdownDocument): MarkdownHeadingInfo[] => headingsIn(children);
