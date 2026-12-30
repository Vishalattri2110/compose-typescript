import { isSameMark } from "./marks.ts";
import type { EditorInline, EditorLineBreak, EditorMark, EditorText } from "./nodes.ts";

export interface MarkBranch {
  mark: EditorMark;
  children: MarkPart[];
}
/** Of the marks of a text at the end, only "code" still counts. All others are around it. */
export type MarkPart = MarkBranch | EditorText | EditorLineBreak;
export const isBranch = (part: MarkPart): part is MarkBranch => "mark" in part;

export const isCodeText = (part: EditorText): boolean => part.marks?.some(({ type }) => type === "code") ?? false;

const marksOf = (node: EditorInline | undefined): readonly EditorMark[] => (node?.type === "text" ? node.marks ?? [] : []);

/** Marks lie side by side in a document, and inside of each other in HTML and in Markdown. The one that goes on longest is on the outside. */
export const markTree = (nodes: readonly EditorInline[], around: readonly EditorMark[] = []): MarkPart[] => {
  const parts: MarkPart[] = [];
  for (let i = 0; i < nodes.length;) {
    const node = nodes[i];
    const open = marksOf(node).filter((mark) => mark.type !== "code" && !around.some((other) => isSameMark(mark, other)));
    if (!open.length) {
      parts.push(node);
      i++;
      continue;
    }
    const endOf = (mark: EditorMark): number => {
      let end = i + 1;
      // A new line between two bold ones is part of it. At the end it is not.
      for (let at = end; at < nodes.length; at++) {
        if (marksOf(nodes[at]).some((other) => isSameMark(mark, other))) end = at + 1;
        else if (nodes[at].type !== "lineBreak") break;
      }
      return end;
    };
    const [mark, end] = open.map((mark) => [mark, endOf(mark)] as const).reduce((best, next) => (next[1] > best[1] ? next : best));
    parts.push({ mark, children: markTree(nodes.slice(i, end), [...around, mark]) });
    i = end;
  }
  return parts;
};
