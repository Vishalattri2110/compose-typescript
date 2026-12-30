import type { MarkdownBlock, MarkdownDocument, MarkdownInline, MarkdownItem } from "../../markdown/nodes.ts";
import { parseMarkdown } from "../../markdown/parse-markdown.ts";
import { joinTexts, linesOf, textWith } from "./marks.ts";
import { documentOf } from "./document-of.ts";
import type { EditorBlock, EditorDocument, EditorInline, EditorMark, EditorPicture } from "./nodes.ts";
import { readDocument, type ReadDocumentOptions } from "./read-document.ts";

const MARKS = { strong: "bold", emphasis: "italic", strike: "strike", underline: "underline" } as const;
/** A picture is a block here, so it can only be told apart until its paragraph is divided. */
type Part = EditorInline | EditorPicture;

const inlinesOf = (nodes: readonly MarkdownInline[], marks: readonly EditorMark[] = []): Part[] => nodes.flatMap((node): Part[] => {
  switch (node.type) {
    // A line that ends in the source goes on here.
    case "text": return [textWith(node.text.replace(/\n/g, " "), marks)];
    case "inlineHtml": return [textWith(node.text.replace(/\n/g, " "), marks)];
    case "codeSpan": return [textWith(node.text, [...marks.filter(({ type }) => type !== "code"), { type: "code" }])];
    case "lineBreak": return [{ type: "lineBreak" }];
    case "image": return [{ type: "picture", src: node.src, contentDescription: node.alt, ...(node.width && node.height && { width: node.width, height: node.height }) }];
    case "link": return inlinesOf(node.children, [...marks.filter(({ type }) => type !== "link"), { type: "link", href: node.href, ...(node.title && { title: node.title }) }]);
    default: {
      const type = MARKS[node.type];
      return inlinesOf(node.children, marks.some((mark) => mark.type === type) ? marks : [...marks, { type }]);
    }
  }
});
const withoutPictures = (parts: readonly Part[]): EditorInline[] => joinTexts(parts.map((part) => (part.type === "picture" ? { type: "text", text: part.contentDescription } : part)));
const withoutSpaces = (nodes: EditorInline[]): EditorInline[] => joinTexts(nodes.map((node, i) => {
  if (node.type !== "text") return node;
  let { text } = node;
  if (!i) text = text.trimStart();
  if (i === nodes.length - 1) text = text.trimEnd();
  return { ...node, text };
}));

/** The text before a picture, the picture, and the text after it. */
const divided = (parts: readonly Part[], make: (children: EditorInline[]) => EditorBlock): EditorBlock[] => {
  if (!parts.some(({ type }) => type === "picture")) return [make(joinTexts(parts as EditorInline[]))];
  const blocks: EditorBlock[] = [];
  let line: EditorInline[] = [];
  const end = () => {
    const children = withoutSpaces(line);
    if (children.some(({ type }) => type === "text")) blocks.push(make(children));
    line = [];
  };
  for (const part of parts) {
    if (part.type !== "picture") line.push(part);
    else {
      end();
      blocks.push(part);
    }
  }
  end();
  return blocks;
};

const itemOf = ({ isChecked, children }: MarkdownItem, isTask: boolean): { isChecked?: boolean; children: EditorBlock[] } => {
  const blocks = children.flatMap(blockOf);
  if (isTask) return { isChecked: isChecked === true, children: blocks };
  if (isChecked === undefined) return { children: blocks };
  // One task among other items: its box stays as a text.
  const [first, ...others] = blocks;
  const box = textWith(isChecked ? "[x] " : "[ ] ", []);
  return { children: first?.type === "paragraph" ? [{ ...first, children: joinTexts([box, ...first.children]) }, ...others] : [{ type: "paragraph", children: [box] }, ...blocks] };
};
const blockOf = (block: MarkdownBlock): EditorBlock[] => {
  switch (block.type) {
    case "paragraph": return divided(inlinesOf(block.children), (children) => ({ type: "paragraph", children }));
    case "heading": return divided(inlinesOf(block.children), (children) => ({ type: "heading", level: block.level, children }));
    case "quote": return [{ type: "quote", children: block.children.flatMap(blockOf) }];
    case "list": {
      const isTask = !block.isOrdered && block.items.every(({ isChecked }) => isChecked !== undefined);
      return [{
        type: "list", kind: block.isOrdered ? "number" : isTask ? "task" : "bullet", ...(block.start !== undefined && { start: block.start }),
        items: block.items.map((item) => ({ type: "item", ...itemOf(item, isTask) })),
      }];
    }
    case "code": return [{ type: "code", text: block.text.replace(/\n$/, ""), ...(block.language && { language: block.language }) }];
    case "html": return [{ type: "paragraph", children: linesOf(block.text.replace(/\n+$/, "")) }];
    case "divider": return [block];
    case "table": return [{ type: "table", align: block.align, rows: [block.head, ...block.rows].map((cells) => cells.map((cell) => withoutPictures(inlinesOf(cell)))) }];
  }
};

/**
 * A text in Markdown, or what parseMarkdown() has read, as a document for an editor. HTML in it stays as text. A picture within a line becomes a block of
 * its own, which divides the line, and is no link anymore. In load() the browser needs no parser for it.
 */
export const documentFromMarkdown = (markdown: string | MarkdownDocument, options?: ReadDocumentOptions): EditorDocument => {
  const { children } = typeof markdown === "string" ? parseMarkdown(markdown, { maxLength: options?.maxLength ?? 2_000_000 }) : markdown;
  return readDocument(documentOf(children.flatMap(blockOf)), options).document;
};
