import { addressOf, fenceFor, markdownLine } from "./markdown-line.ts";
import type { EditorBlock, EditorDocument, EditorItem, EditorList, EditorTable } from "./nodes.ts";

/** A sign that only counts at the start of a line. */
const atStart = (line: string): string => line.replace(/^(#{1,6}(?=\s|$)|[-+=])/, "\\$1").replace(/^(\d{1,9})([.)])/, "$1\\$2");
const paragraph = (block: Extract<EditorBlock, { type: "paragraph" }>): string => markdownLine(block.children, "\\\n").split("\n").map(atStart).join("\n");
const oneLine = (text: string): string => text.replace(/\s+/g, " ").trim();
const indented = (text: string, by: string): string => text.replace(/\n(?!\n|$)/g, `\n${by}`);

const tableOf = ({ align, rows }: EditorTable): string => {
  const cells = rows.map((row) => `| ${row.map((cell) => markdownLine(cell, " ").replace(/(\\*)\|/g, (found, signs: string) => (signs.length % 2 ? found : `${signs}\\|`))).join(" | ")} |`);
  const signs = align.map((side) => (side === "center" ? ":-:" : side === "end" ? "--:" : side === "start" ? ":--" : "---"));
  return [cells[0], `| ${signs.join(" | ")} |`, ...cells.slice(1)].join("\n");
};
const itemOf = ({ isChecked, children }: EditorItem, sign: string, isTask: boolean, isTight: boolean): string => {
  const box = isTask ? (isChecked ? "[x] " : "[ ] ") : "";
  // Only a line of text can have a box.
  const [first, ...others] = isTask ? children.filter((block) => blocksOf([block])) : children;
  const blocks: EditorBlock[] = isTask && first?.type === "heading" ? [{ type: "paragraph", children: first.children }, ...others] : first ? [first, ...others] : [];
  return sign + box + indented(blocksOf(blocks, isTight ? "\n" : "\n\n"), " ".repeat(sign.length));
};
/** Directly below a text, a list only begins with the number 1 and with an item that has something in it. */
const canFollowText = (block: EditorBlock): boolean => block.type === "list" && !block.start && block.items[0].children[0]?.type === "paragraph" && blocksOf(block.items[0].children.slice(0, 1)) !== "";
const isTight = ({ items }: EditorList): boolean => items.every(({ children }) => children.every((block, i) => (i === 0 ? block.type === "paragraph" : canFollowText(block) && children[i - 1].type !== "list")));
const listOf = (list: EditorList, isSecond: boolean): string => {
  const tight = isTight(list);
  // A box without a text is no task in Markdown, and then none of the others would be one.
  const items = list.kind === "task" ? list.items.filter(({ children }) => blocksOf(children)) : list.items;
  return items.map((item, i) => {
    const sign = list.kind === "number" ? `${(list.start ?? 1) + i}${isSecond ? ")" : "."} ` : isSecond ? "* " : "- ";
    return itemOf(item, sign, list.kind === "task", tight).trimEnd();
  }).join(tight ? "\n" : "\n\n");
};
const blockOf = (block: EditorBlock, isSecond: boolean): string => {
  switch (block.type) {
    case "paragraph": return paragraph(block);
    case "heading": return `${"#".repeat(block.level)} ${markdownLine(block.children, " ").replace(/#$/, "\\#")}`.trimEnd();
    case "quote": return blocksOf(block.children).split("\n").map((line) => (line ? `> ${line}` : ">")).join("\n");
    case "list": return listOf(block, isSecond);
    case "code": {
      const fence = fenceFor(block.text, 3);
      return `${fence}${block.language ?? ""}\n${block.text}${block.text ? "\n" : ""}${fence}`;
    }
    // Not "---" or "***", which would be something else in an item.
    case "divider": return "___";
    case "picture": return `![${oneLine(block.contentDescription).replace(/[\\`*_~[\]<>|]/g, "\\$&")}](${addressOf(block.src)})`;
    case "table": return tableOf(block);
  }
};
const signKind = (block: EditorBlock | undefined): string | undefined => (block?.type === "list" ? (block.kind === "number" ? "number" : "bullet") : undefined);
const blocksOf = (blocks: readonly EditorBlock[], between = "\n\n"): string => {
  let last: EditorBlock | undefined;
  let isSecond = false;
  return blocks.flatMap((block) => {
    // Two lists that follow each other would be one, so the second has another sign.
    isSecond = signKind(block) !== undefined && signKind(block) === signKind(last) && !isSecond;
    const text = blockOf(block, isSecond);
    if (!text && block.type === "paragraph") return [];
    last = block;
    return [text];
  }).join(between);
};

/**
 * A document as Markdown, which parseMarkdown() and every other reader of it understand. What Markdown has no sign for is lost: underlining, empty
 * paragraphs and tasks, spaces at both ends of a paragraph, new lines in headings and cells, and the size of pictures. The text itself never is.
 */
export const documentToMarkdown = ({ children }: EditorDocument): string => blocksOf(children);
