import type { MarkdownInline, MarkdownNode } from "../nodes.ts";

/** Hebrew, Arabic, Syriac, Thaana, N'Ko, Adlam, and others that are written from right to left. */
const RIGHT_TO_LEFT = /[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}\p{Script=Samaritan}\p{Script=Mandaic}\p{Script=Adlam}\p{Script=Hanifi_Rohingya}]/u;
const LETTER = /\p{L}/u;

const insideOf = (node: MarkdownNode): readonly MarkdownNode[] => {
  if (node.type === "table") return node.head.flat() as MarkdownInline[];
  return "children" in node ? node.children : node.type === "list" ? node.items : [];
};
const firstLetterOf = (nodes: readonly MarkdownNode[]): string | undefined => {
  for (const node of nodes) {
    const letter = node.type === "text" ? LETTER.exec(node.text)?.[0] : firstLetterOf(insideOf(node));
    if (letter) return letter;
  }
  return undefined;
};

/**
 * The first letter decides, as for `dir="auto"`. That does not look into elements with a direction of their own, so lists, quotes, and tables, which
 * are full of them, need this.
 */
export const directionOf = (nodes: readonly MarkdownNode[]): "ltr" | "rtl" | undefined => {
  const letter = firstLetterOf(nodes);
  return letter ? (RIGHT_TO_LEFT.test(letter) ? "rtl" : "ltr") : undefined;
};
