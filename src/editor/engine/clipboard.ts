import { Fragment, Slice, type Node, type Schema } from "prosemirror-model";
import type { EditorState as EngineState } from "prosemirror-state";
import { isAllowedAddress } from "../../markdown/content/safe-addresses.ts";
import { documentToText, documentFromText, wordsOf } from "../document/document-text.ts";
import { blocksWithFeatures, type EditorFeatures } from "../document/features.ts";
import { documentOf } from "../document/document-of.ts";
import type { EditorBlock, EditorInline } from "../document/nodes.ts";
import { isBranch, isCodeText, markTree, type MarkPart } from "../document/mark-tree.ts";
import { readDocument, type ReadDocumentOptions } from "../document/read-document.ts";
import { blocksFromHtml } from "../html/read-html.ts";
import { blocksFrom, nodesOf } from "./convert.ts";

/** Between two editors, so nothing gets lost on the way through HTML. It is checked like everything else: any page can write it. */
const OWN_TYPE = "application/x-compose-typescript-document";
/** More than this is not read. The plain text next to it is taken then. */
const MOST_HTML = 20_000_000;

export interface PasteOptions {
  schema: Schema;
  features: EditorFeatures;
  limits: ReadDocumentOptions;
  remotePictures: boolean;
}

const isLine = (node: Node | null | undefined): boolean => node?.type.name === "paragraph";
/** The first and the last paragraph go on in the line where they land. A heading or a list stays one. */
const sliceOf = (blocks: readonly EditorBlock[], { schema, features }: PasteOptions): Slice => {
  const content = Fragment.from(nodesOf(schema, blocksWithFeatures(blocks, features)));
  return new Slice(content, isLine(content.firstChild) ? 1 : 0, isLine(content.lastChild) ? 1 : 0);
};
const checked = (blocks: EditorBlock[], { limits }: PasteOptions): EditorBlock[] => readDocument(documentOf(blocks), limits).document.children;

/** What lies on the clipboard, or was dropped, as something to insert. Null when there is no text in it. */
export const sliceFrom = (data: DataTransfer, options: PasteOptions, isPlain: boolean): Slice | null => {
  const text = data.getData("text/plain") || data.getData("text/uri-list").replace(/\r?\n/g, " ");
  if (!isPlain) {
    const own = readOwn(data.getData(OWN_TYPE), options);
    if (own) return own;
    const html = data.getData("text/html");
    if (html && html.length < MOST_HTML) {
      const blocks = checked(blocksFromHtml(html, { ...options.limits, remotePictures: options.remotePictures }), options);
      // Nobody can write in a table here yet, so one from elsewhere becomes lines that people can go on with.
      if (blocks.length) return sliceOf(blocks, { ...options, features: { ...options.features, table: false } });
    }
  }
  if (!text) return null;
  const { children } = documentFromText(text.slice(0, options.limits.maxLength ?? 2_000_000));
  return children.length ? sliceOf(checked(children, options), options) : new Slice(Fragment.from(options.schema.nodes.paragraph.create(null, options.schema.text(text.replace(/\s+/g, " ")))), 1, 1);
};
const readOwn = (json: string, options: PasteOptions): Slice | null => {
  if (!json) return null;
  try {
    const { document, openStart, openEnd } = JSON.parse(json) as Record<string, unknown>;
    const { document: read } = readDocument(document, options.limits);
    if (!read.children.length) return null;
    // Another website can write this too. Only what was copied on this page may bring pictures that are then loaded from elsewhere.
    const isOurs = json === lastWritten || options.remotePictures;
    const { content, ...ends } = sliceOf(read.children, isOurs ? options : { ...options, features: { ...options.features, picture: false } });
    const depth = (open: unknown, most: number) => (Number.isInteger(open) ? Math.max(0, Math.min(most, open as number)) : 0);
    const most = Slice.maxOpen(content);
    return new Slice(content, Math.max(ends.openStart, depth(openStart, most.openStart)), Math.max(ends.openEnd, depth(openEnd, most.openEnd)));
  } catch {
    return null;
  }
};
/** One address, which then becomes the link of what is selected. */
export const addressFrom = (data: DataTransfer, schemes: readonly string[]): string | null => {
  const text = data.getData("text/plain").trim();
  return /^(https?:\/\/|mailto:|tel:)\S+$/i.test(text) && isAllowedAddress(text, schemes) ? text : null;
};

const escapeHtml = (text: string): string => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const TAGS: Record<string, string> = { bold: "strong", italic: "em", underline: "u", strike: "del" };
const lineHtml = (parts: readonly MarkPart[]): string => parts.map((part) => {
  if (!isBranch(part)) return part.type === "lineBreak" ? "<br>" : isCodeText(part) ? `<code>${escapeHtml(part.text)}</code>` : escapeHtml(part.text);
  const inside = lineHtml(part.children);
  return part.mark.type === "link" ? `<a href="${escapeHtml(part.mark.href)}">${inside}</a>` : `<${TAGS[part.mark.type]}>${inside}</${TAGS[part.mark.type]}>`;
}).join("");
const inlineHtml = (nodes: readonly EditorInline[]): string => lineHtml(markTree(nodes));
/** Plain HTML for other programs, without a class or a style. */
const htmlOf = (blocks: readonly EditorBlock[]): string => blocks.map((block) => {
  switch (block.type) {
    case "paragraph": return `<p>${inlineHtml(block.children)}</p>`;
    case "heading": return `<h${block.level}>${inlineHtml(block.children)}</h${block.level}>`;
    case "quote": return `<blockquote>${htmlOf(block.children)}</blockquote>`;
    case "list": {
      const tag = block.kind === "number" ? "ol" : "ul";
      const items = block.items.map((item) => `<li>${block.kind === "task" ? `<input type="checkbox" disabled${item.isChecked ? " checked" : ""}> ` : ""}${item.children.length === 1 && item.children[0].type === "paragraph" ? inlineHtml(item.children[0].children) : htmlOf(item.children)}</li>`);
      return `<${tag}${block.start ? ` start="${block.start}"` : ""}>${items.join("")}</${tag}>`;
    }
    case "code": return `<pre><code${block.language ? ` class="language-${escapeHtml(block.language)}"` : ""}>${escapeHtml(block.text)}</code></pre>`;
    case "divider": return "<hr>";
    case "picture": return `<img src="${escapeHtml(absolute(block.src))}" alt="${escapeHtml(block.contentDescription)}">`;
    case "table": return `<table>${block.rows.map((cells, row) => `<tr>${cells.map((cell) => (row ? `<td>${inlineHtml(cell)}</td>` : `<th>${inlineHtml(cell)}</th>`)).join("")}</tr>`).join("")}</table>`;
  }
}).join("");
const absolute = (src: string): string => {
  try {
    return new URL(src, location.href).href;
  } catch {
    return src;
  }
};

let lastWritten = "";
/** Puts the selection on the clipboard: for other programs as HTML and as text, and for this editor as it is. */
export const writeSelection = ({ selection }: EngineState, data: DataTransfer): void => {
  const { content, openStart, openEnd } = selection.content();
  const blocks = blocksFrom(content);
  const [first] = blocks;
  const isPartOfLine = blocks.length === 1 && first.type === "paragraph" && openStart > 0 && openEnd > 0;
  data.clearData();
  data.setData("text/html", isPartOfLine ? inlineHtml(first.children) : htmlOf(blocks));
  data.setData("text/plain", blocks.length === 1 && "children" in first && first.type !== "quote" ? wordsOf(first.children) : documentToText(documentOf(blocks)));
  lastWritten = JSON.stringify({ document: documentOf(blocks), openStart, openEnd });
  data.setData(OWN_TYPE, lastWritten);
};
