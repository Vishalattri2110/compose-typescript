import type { MarkdownBlock, MarkdownDocument, MarkdownInline, MarkdownItem } from "../../markdown/nodes.ts";
import { textOf } from "../../markdown/text-of.ts";
import { HeadingIds } from "../../markdown/parser/heading-ids.ts";
import { isBranch, isCodeText, markTree, type MarkPart } from "../document/mark-tree.ts";
import type { EditorBlock, EditorDocument, EditorInline, EditorItem } from "../document/nodes.ts";
import { checkedDocument } from "../document/read-document.ts";

const MARKS = { bold: "strong", italic: "emphasis", strike: "strike", underline: "underline" } as const;
const inlineOf = (part: MarkPart): MarkdownInline => {
  if (!isBranch(part)) {
    if (part.type === "lineBreak") return part;
    return { type: isCodeText(part) ? "codeSpan" : "text", text: part.text };
  }
  const { mark } = part;
  const children = part.children.map(inlineOf);
  if (mark.type === "link") return { type: "link", href: mark.href, ...(mark.title && { title: mark.title }), children };
  return { type: MARKS[mark.type as keyof typeof MARKS], children };
};
export const inlinesOf = (nodes: readonly EditorInline[]): MarkdownInline[] => markTree(nodes).map(inlineOf);

/** With more than a text and a list in one item, there is room between the items. */
const isLoose = ({ children }: EditorItem): boolean => children.some((block, i) => i > 0 && block.type !== "list");

const blockOf = (block: EditorBlock, ids: HeadingIds): MarkdownBlock => {
  switch (block.type) {
    case "paragraph": return { type: "paragraph", children: inlinesOf(block.children) };
    case "heading": {
      const children = inlinesOf(block.children);
      return { type: "heading", level: block.level, id: ids.next(textOf(children)), children };
    }
    case "quote": return { type: "quote", children: blocksOf(block.children, ids) };
    case "list": return {
      type: "list", isOrdered: block.kind === "number", ...(block.start !== undefined && { start: block.start }), isLoose: block.items.some(isLoose),
      items: block.items.map((item): MarkdownItem => ({ type: "item", ...(block.kind === "task" && { isChecked: item.isChecked === true }), children: blocksOf(item.children, ids) })),
    };
    case "code": return { type: "code", text: block.text, ...(block.language && { language: block.language }) };
    case "divider": return { type: "divider" };
    case "picture": return {
      type: "paragraph", children: [{ type: "image", src: block.src, alt: block.contentDescription, ...(block.width && block.height && { width: block.width, height: block.height }) }],
    };
    case "table": {
      const [head, ...rows] = block.rows.map((cells) => cells.map(inlinesOf));
      return { type: "table", align: block.align, head, rows };
    }
  }
};
const blocksOf = (blocks: readonly EditorBlock[], ids: HeadingIds): MarkdownBlock[] => blocks.map((block) => blockOf(block, ids));

/** The same text as the elements of Markdown, which every design system can show already. */
export const documentNodes = (document: EditorDocument, idPrefix = ""): MarkdownDocument =>
  ({ type: "document", children: blocksOf(checkedDocument(document).children, new HeadingIds(idPrefix)) });
