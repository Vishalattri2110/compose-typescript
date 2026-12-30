import { joinTexts, sortMarks } from "../src/editor/document/marks.ts";
import { documentOf } from "../src/editor/document/document-of.ts";
import type { EditorBlock, EditorDocument, EditorInline, EditorMark } from "../src/editor/document/nodes.ts";

/** The same documents each time, so a failure can be looked at. */
export const randomOf = (seed: number) => {
  let state = seed >>> 0 || 1;
  const next = () => {
    state = (Math.imul(state ^ (state >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0;
    const mixed = Math.imul(state ^ (state >>> 12), 0x297a2d39) >>> 0;
    return ((mixed ^ (mixed >>> 15)) >>> 0) / 2 ** 32;
  };
  const below = (n: number) => Math.floor(next() * n);
  return { below, pick: <T>(items: readonly T[]): T => items[below(items.length)], maybe: (chance: number) => next() < chance };
};
const WORDS = ["word", "two words", "a", " space before", "space after ", "*", "**", "_x_", "[link](x)", "`", "``", "~~", "<b>", "&amp;", "&", "#", "# no", "- no", "1. no", "> no", "+", "=", "===", "---", "|", "a | b", "\\", "!", "![", "(x)", ".", ":", "é", "日本", "😀", "שלום",
  "https://example.com", "www.example.com", "me@example.com", "a*b*c", "end.", "\"q\"", "1)", "-", "]", "x\\", "http", ":-- | --:"];
const LINKS = ["https://example.com/a", "/about", "mailto:me@example.com", "https://example.com/a_(b)?x=1&copy;=2", "#top", "/a b"];

export const randomDocument = (seed: number): EditorDocument => {
  const { below, pick, maybe } = randomOf(seed);
  const marks = (): EditorMark[] => sortMarks([
    ...(["bold", "italic", "strike", "code"] as const).filter(() => maybe(0.25)).map((type) => ({ type })), ...(maybe(0.15) ? [{ type: "link" as const, href: pick(LINKS), ...(maybe(0.3) && { title: pick(["Title", "a \"b\" &amp; \\c"]) }) }] : []),
  ]);
  // Readers disagree about "\\|" within code in a table, so that is not asked for.
  const line = (hasBreaks = true): EditorInline[] => joinTexts(Array.from({ length: 1 + below(6) }, (): EditorInline => {
    if (hasBreaks && maybe(0.08)) return { type: "lineBreak" };
    const own = marks();
    return { type: "text", text: pick(WORDS), ...(own.length && { marks: own }) };
  })).map((node) => (node.type === "text" ? { ...node, text: node.text.replaceAll("\\|", "|") } : node));
  const block = (depth: number): EditorBlock => {
    const kind = below(depth > 3 ? 6 : 11);
    if (kind < 3) return { type: "paragraph", children: line() };
    if (kind === 3) return { type: "heading", level: (1 + below(6)) as 1, children: line(false) };
    if (kind === 4) return { type: "code", text: pick(["a", "a\n\n  b", "```\nx", "", "\t`tab`", "````"]), ...(maybe(0.5) && { language: "ts" }) };
    if (kind === 5) return maybe(0.5) ? { type: "divider" } : { type: "picture", src: pick(["/a.png", "https://example.com/a (1).png"]), contentDescription: pick(["", "A dog", "[a] *b*"]) };
    if (kind === 6) return { type: "table", align: [pick([null, "start", "end", "center"] as const), null], rows: Array.from({ length: 1 + below(3) }, () => [line(false), line(false)]) };
    if (kind < 8) return { type: "quote", children: blocks(depth + 1, 3) };
    const list = pick(["bullet", "number", "task"] as const);
    return {
      type: "list", kind: list, ...(list === "number" && maybe(0.3) && { start: 7 }),
      items: Array.from({ length: 1 + below(3) }, () => ({ type: "item" as const, ...(list === "task" && { isChecked: maybe(0.5) }), children: maybe(0.7) || list === "task" ? [{ type: "paragraph" as const, children: list === "task" ? joinTexts([{ type: "text", text: "Task " }, ...line()]) : line() }, ...(maybe(0.4) ? blocks(depth + 1, 2) : [])] : blocks(depth + 1, 2) })),
    };
  };
  const blocks = (depth: number, most: number): EditorBlock[] => Array.from({ length: 1 + below(most) }, () => block(depth));
  return documentOf(blocks(0, 6));
};
