import type { EditorInline, EditorMark, EditorMarkName, EditorText } from "./nodes.ts";

export const MARK_NAMES: readonly EditorMarkName[] = ["bold", "italic", "underline", "strike", "code"];
/** From the outside to the inside, so the same look is always written the same way. */
const ORDER = ["link", ...MARK_NAMES];

export const sortMarks = (marks: readonly EditorMark[]): EditorMark[] => [...marks].sort((a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type));
export const isSameMark = (a: EditorMark, b: EditorMark): boolean => a.type === b.type && (a.type !== "link" || (a.href === (b as typeof a).href && a.title === (b as typeof a).title));
const hasSameMarks = ({ marks: a = [] }: EditorText, { marks: b = [] }: EditorText): boolean => a.length === b.length && a.every((mark, i) => isSameMark(mark, b[i]));

export const textWith = (text: string, marks: readonly EditorMark[]): EditorText => (marks.length ? { type: "text", text, marks: sortMarks(marks) } : { type: "text", text });

/** One text for each look. Texts without letters are left out. */
export const joinTexts = (nodes: readonly EditorInline[]): EditorInline[] => {
  const joined: EditorInline[] = [];
  for (const node of nodes) {
    const last = joined.at(-1);
    if (node.type === "text" && !node.text) continue;
    if (node.type === "text" && last?.type === "text" && hasSameMarks(last, node)) joined[joined.length - 1] = { ...last, text: last.text + node.text };
    else joined.push(node);
  }
  return joined;
};

/** Text of several lines, as parts of one paragraph. */
export const linesOf = (text: string, marks: readonly EditorMark[] = []): EditorInline[] =>
  text.split(/\r\n?|\n/).flatMap((line, i): EditorInline[] => [...(i ? [{ type: "lineBreak" } as const] : []), ...(line ? [textWith(line, marks)] : [])]);
