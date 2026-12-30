import type { MarkdownNode, MarkdownTable } from "./nodes.ts";

/** All that a reader sees, without marks and without HTML: for names, ids, descriptions, and searching. */
export const textOf = (nodes: readonly MarkdownNode[]): string => nodes.map(textOfNode).join("");
const textOfTable = ({ head, rows }: MarkdownTable): string => [head, ...rows].map((cells) => cells.map(textOf).join(" ")).join("\n");
const textOfNode = (node: MarkdownNode): string => {
  switch (node.type) {
    case "text": case "codeSpan": return node.text;
    case "image": return node.alt;
    case "lineBreak": return "\n";
    case "inlineHtml": case "html": return "";
    case "code": return `${node.text}\n`;
    case "divider": return "\n";
    case "list": return textOf(node.items);
    case "table": return `${textOfTable(node)}\n`;
    case "paragraph": case "heading": return `${textOf(node.children)}\n`;
    default: return textOf(node.children);
  }
};
