import type { EditorBlock, EditorDocument, EditorInline } from "./nodes.ts";
import { documentOf } from "./document-of.ts";
import { linesOf } from "./marks.ts";
import { cleanText, markChecked } from "./read-document.ts";

export const wordsOf = (nodes: readonly EditorInline[]): string => nodes.map((node) => (node.type === "text" ? node.text : "\n")).join("");

const indented = (text: string, by: string): string => text.replace(/\n(?=.)/g, `\n${by}`);
const textOfBlock = (block: EditorBlock): string => {
  switch (block.type) {
    case "paragraph": case "heading": return wordsOf(block.children);
    case "code": return block.text;
    case "divider": return "---";
    case "picture": return block.contentDescription;
    case "quote": return textOfBlocks(block.children);
    case "table": return block.rows.map((cells) => cells.map((cell) => wordsOf(cell).replaceAll("\n", " ")).join("\t")).join("\n");
    case "list": return block.items.map((item, i) => {
      const sign = block.kind === "number" ? `${(block.start ?? 1) + i}. ` : block.kind === "task" ? (item.isChecked ? "[x] " : "[ ] ") : "- ";
      return sign + indented(item.children.map(textOfBlock).filter(Boolean).join("\n"), "  ");
    }).join("\n");
  }
};
const textOfBlocks = (blocks: readonly EditorBlock[]): string => blocks.map(textOfBlock).filter(Boolean).join("\n\n");

/** All that a reader sees, without the look: for a search, a preview, or a message. Lists keep their signs, and columns have a tab between them. */
export const documentToText = ({ children }: EditorDocument): string => textOfBlocks(children);

/** A text without any look. Empty lines are between paragraphs. */
export const documentFromText = (text: string): EditorDocument =>
  markChecked(documentOf(cleanText(text).replace(/\r\n?/g, "\n").split(/\n[^\S\n]*\n\s*/).filter((part) => part.trim()).map((part) => ({ type: "paragraph", children: linesOf(part.replace(/^\n+|\n+$/g, "")) }))));

const lengths = new WeakMap<EditorBlock, number>();
const lengthOfText = (text: string): number => {
  let length = text.length;
  for (const _ of text.matchAll(/[\ud800-\udbff][\udc00-\udfff]/g)) length--;
  return length;
};
const lengthOfLine = (nodes: readonly EditorInline[]): number => nodes.reduce((sum, node) => sum + (node.type === "text" ? lengthOfText(node.text) : 1), 0);
const sum = <T>(items: readonly T[], of: (item: T) => number): number => items.reduce((all, item) => all + of(item), 0);
const measure = (block: EditorBlock): number => {
  switch (block.type) {
    case "paragraph": case "heading": return lengthOfLine(block.children);
    case "code": return lengthOfText(block.text);
    case "quote": return sum(block.children, lengthOf);
    case "list": return sum(block.items, (item) => sum(item.children, lengthOf));
    case "table": return sum(block.rows, (cells) => sum(cells, lengthOfLine));
    default: return 0;
  }
};
const lengthOf = (block: EditorBlock): number => {
  let length = lengths.get(block);
  if (length === undefined) lengths.set(block, length = measure(block));
  return length;
};
/** Letters that people wrote. Signs of lists, line ends between blocks, and descriptions of pictures do not count. */
export const documentLength = ({ children }: EditorDocument): number => sum(children, lengthOf);
