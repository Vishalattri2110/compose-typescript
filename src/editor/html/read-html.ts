import { IMAGE_SCHEMES, isAllowedAddress } from "../../markdown/content/safe-addresses.ts";
import { addAll, largest } from "../document/large-lists.ts";
import { joinTexts, textWith } from "../document/marks.ts";
import { documentOf } from "../document/document-of.ts";
import type { EditorBlock, EditorDocument, EditorHeadingLevel, EditorInline, EditorItem, EditorList, EditorMark } from "../document/nodes.ts";
import { readDocument, type ReadDocumentOptions } from "../document/read-document.ts";
import { isCodeStyle, isHidden, isWordSign, keepsSpaces, marksIn, wordListLevel } from "./pasted-style.ts";

export interface ReadHtmlOptions extends ReadDocumentOptions {
  /** Pictures of other websites stay pictures. They are then loaded from there by everybody who sees the text. Without it, each becomes a link. Default: false */
  remotePictures?: boolean;
}

/** Nothing in these is text for people. */
const LEFT_OUT = new Set([
  "SCRIPT", "STYLE", "TITLE", "META", "LINK", "BASE", "TEMPLATE", "NOSCRIPT", "IFRAME", "FRAME", "FRAMESET", "OBJECT", "EMBED", "APPLET", "PARAM", "CANVAS", "AUDIO", "VIDEO", "SOURCE", "TRACK", "MAP", "AREA", "INPUT", "SELECT", "BUTTON",
  "DATALIST", "OPTION", "PROGRESS", "METER", "DIALOG", "XML",
]);
const BLOCKS = new Set([
  "ADDRESS", "ARTICLE", "ASIDE", "BLOCKQUOTE", "BODY", "CAPTION", "CENTER", "DD", "DETAILS", "DIV", "DL", "DT", "FIELDSET", "FIGCAPTION", "FIGURE", "FOOTER", "FORM", "H1", "H2", "H3", "H4", "H5", "H6", "HEADER", "HR", "HTML", "LEGEND", "LI", "MAIN", "MENU",
  "NAV", "OL", "P", "PRE", "SECTION", "SUMMARY", "TABLE", "TBODY", "TD", "TFOOT", "TH", "THEAD", "TR", "UL",
]);
/** The parser of a browser stops at 512, but a tree can come from elsewhere. */
const MOST_LEVELS = 600;

const isElement = (node: Node): node is Element => node.nodeType === 1;
const isInHtml = (el: Element): boolean => el.namespaceURI === "http://www.w3.org/1999/xhtml";
const textOfCode = (node: Node): string => {
  let text = "";
  // Lines are elements of their own in some editors, and in others there are signs for a new line between them.
  const add = (at: Node, level: number): void => {
    if (at.nodeType === 3) text += at.nodeValue;
    else if (level < MOST_LEVELS && isElement(at) && !LEFT_OUT.has(at.tagName)) {
      if (at.tagName === "BR") text += "\n";
      else {
        const isLine = level > 0 && BLOCKS.has(at.tagName);
        if (isLine && text && !text.endsWith("\n")) text += "\n";
        const before = text.length;
        for (const child of at.childNodes) add(child, level + 1);
        if (isLine && (text.length === before || !text.endsWith("\n"))) text += "\n";
      }
    }
  };
  add(node, 0);
  return text.replace(/\u00a0/g, " ").replace(/\r\n?/g, "\n").replace(/\n$/, "");
};
/** `textContent` of a browser can do this too. Other parsers go too deep for it. */
const allTextOf = (node: Node): string => {
  let text = "";
  for (const waiting = [node]; waiting.length;) {
    const next = waiting.pop()!;
    if (next.nodeType === 3) text += next.nodeValue;
    else if (!isElement(next) || !LEFT_OUT.has(next.tagName)) for (let i = next.childNodes.length - 1; i >= 0; i--) waiting.push(next.childNodes[i]);
  }
  return text;
};
const languageOf = (el: Element): string | undefined => {
  for (const at of [el, el.firstElementChild, el.parentElement]) {
    const [, name] = /\b(?:language|lang|highlight-source)-([\w+#.-]+)/.exec(at?.getAttribute("class") ?? "") ?? [];
    if (name ?? at?.getAttribute("data-language")) return name ?? at!.getAttribute("data-language")!;
  }
  return undefined;
};
const numberIn = (el: Element, name: string): number | undefined => {
  const value = Number(/^\d+/.exec(el.getAttribute(name) ?? "")?.[0]);
  return value > 0 ? value : undefined;
};

interface Around {
  marks: readonly EditorMark[];
  /** Spaces and lines count, as in `white-space: pre-wrap`. */
  isPre: boolean;
  level: number;
}

/** Collects lines and blocks while going through the elements once. */
class HtmlReader {
  /** Empty cells that stand for one that reaches over them. A few letters of HTML could otherwise ask for millions. */
  private spareCells = 5_000;
  constructor(private readonly options: ReadHtmlOptions) {}

  blocksIn(parent: Node, around: Around): EditorBlock[] {
    const blocks: EditorBlock[] = [];
    let line: EditorInline[] = [];
    const endLine = () => {
      for (const children of paragraphsOf(line)) blocks.push({ type: "paragraph", children });
      line = [];
    };
    const visit = (node: Node, at: Around): void => {
      if (node.nodeType === 3) return void line.push(textWith(at.isPre ? node.nodeValue! : node.nodeValue!.replace(/[ \t\r\n\f]+/g, " "), at.marks));
      if (!isElement(node) || !isInHtml(node) || LEFT_OUT.has(node.tagName) || isHidden(node) || isWordSign(node)) return;
      if (at.level > MOST_LEVELS) return void line.push(textWith(allTextOf(node), at.marks));
      const inside: Around = { marks: marksIn(node, at.marks), isPre: keepsSpaces(node) ?? at.isPre, level: at.level + 1 };
      if (node.tagName === "BR") return void (node.classList.contains("Apple-interchange-newline") || line.push({ type: "lineBreak" }));
      // Safari writes a space so that it survives.
      if (node.classList.contains("Apple-converted-space")) return void line.push(textWith(" ", at.marks));
      if (node.tagName === "IMG") {
        // Google Docs draws the box of a task.
        if (node.getAttribute("aria-roledescription") === "checkbox") return;
        const picture = this.picture(node, at);
        if (!picture) return;
        if (picture.type !== "picture") return void line.push(picture);
        endLine();
        return void blocks.push(picture);
      }
      if (node.tagName === "A") return void this.visitAll(node, { ...inside, marks: withLink(node, inside.marks) }, visit);
      if (!BLOCKS.has(node.tagName)) return this.visitAll(node, inside, visit);
      endLine();
      addAll(blocks, this.block(node, inside));
    };
    this.visitAll(parent, around, visit);
    endLine();
    return joinLists(blocks);
  }
  private visitAll(parent: Node, around: Around, visit: (node: Node, around: Around) => void): void {
    for (const child of parent.childNodes) visit(child, around);
  }

  private picture(el: Element, { marks }: Around): Extract<EditorBlock, { type: "picture" }> | EditorInline | null {
    const [src, alt] = [(el.getAttribute("src") ?? "").trim(), (el.getAttribute("alt") ?? "").trim()];
    // What begins with "/" was on the other website, and is nothing here.
    const isRemote = /^(https?:)?\/\//i.test(src) && isAllowedAddress(src, IMAGE_SCHEMES);
    if (!isRemote) return alt ? textWith(alt, marks) : null;
    const [width, height] = [numberIn(el, "width"), numberIn(el, "height")];
    if (width !== undefined && height !== undefined && width <= 2 && height <= 2) return null;
    if (this.options.remotePictures) return { type: "picture", src, contentDescription: alt, ...(width && height && { width, height }) };
    return textWith(alt || src.split(/[?#]/)[0].split("/").pop() || src, [...marks.filter(({ type }) => type !== "link"), { type: "link", href: src }]);
  }

  private block(el: Element, around: Around): EditorBlock[] {
    const { tagName } = el;
    if (/^H[1-6]$/.test(tagName)) return this.heading(el, around);
    if (tagName === "HR") return [{ type: "divider" }];
    if (tagName === "PRE" || isCodeStyle(el)) {
      const [text, language] = [textOfCode(el), languageOf(el)];
      if (!text.trim()) return [];
      // One line out of a code editor is mostly a name or a value, for the middle of a sentence.
      if (tagName !== "PRE" && !text.includes("\n")) return [{ type: "paragraph", children: [{ type: "text", text: text.trim() }] }];
      return [{ type: "code", text, ...(language && { language }) }];
    }
    if (tagName === "BLOCKQUOTE") {
      const children = this.blocksIn(el, around);
      return children.length ? [{ type: "quote", children }] : [];
    }
    if (tagName === "UL" || tagName === "OL" || tagName === "MENU") return this.list(el, around);
    // An item without its list, when only a part of it was copied.
    if (tagName === "LI") return [{ type: "list", kind: "bullet", items: [{ type: "item", children: orEmpty(this.blocksIn(el, around)) }] }];
    if (tagName === "TABLE") return this.table(el, around);
    const level = wordListLevel(el);
    if (level !== undefined) return this.wordItem(el, level, around);
    return this.blocksIn(el, around);
  }
  private heading(el: Element, around: Around): EditorBlock[] {
    const level = Number(el.tagName[1]) as EditorHeadingLevel;
    // A heading is bold already. Only a word that stands out in it is worth keeping.
    const isBold = (block: EditorBlock) => block.type === "paragraph" && block.children.every((node) => node.type !== "text" || node.marks?.some(({ type }) => type === "bold"));
    return this.blocksIn(el, around).map((block): EditorBlock => {
      if (block.type !== "paragraph") return block;
      const children = isBold(block) ? joinTexts(block.children.map((node) => (node.type === "text" ? textWith(node.text, (node.marks ?? []).filter(({ type }) => type !== "bold")) : node))) : block.children;
      return { type: "heading", level, children };
    });
  }

  private list(el: Element, around: Around): EditorBlock[] {
    const items: EditorItem[] = [];
    let isTask = false;
    for (const child of el.childNodes) {
      if (!isElement(child)) {
        if (child.nodeType === 3 && child.nodeValue!.trim()) items.push({ type: "item", children: this.blocksIn({ childNodes: [child] } as unknown as Node, around) });
        continue;
      }
      if (LEFT_OUT.has(child.tagName) || isHidden(child)) continue;
      const inside: Around = { ...around, marks: marksIn(child, around.marks), level: around.level + 1 };
      if (child.tagName === "UL" || child.tagName === "OL") {
        // Google Docs and old websites put a list next to the item that it belongs to.
        const nested = this.list(child, inside);
        if (items.length) addAll(items.at(-1)!.children, nested);
        else addAll(items, nested.flatMap((block) => (block.type === "list" ? block.items : [])));
        continue;
      }
      const box = child.getAttribute("role") === "checkbox" ? child.getAttribute("aria-checked") === "true" : checkboxIn(child);
      if (box !== undefined) isTask = true;
      const children = this.blocksIn(child, inside);
      if (children.length || box !== undefined) items.push({ type: "item", ...(box !== undefined && { isChecked: box }), children: orEmpty(children) });
    }
    if (!items.length) return [];
    const kind = isTask ? "task" : el.tagName === "OL" ? "number" : "bullet";
    const start = kind === "number" ? numberIn(el, "start") : undefined;
    return [{ type: "list", kind, ...(start && start !== 1 && { start }), items: items.map(({ isChecked, ...item }) => (isTask ? { ...item, isChecked: isChecked === true } : item)) }];
  }
  /** A list with one item, which joinLists() then puts where it belongs. */
  private wordItem(el: Element, level: number, around: Around): EditorBlock[] {
    const sign = [...el.querySelectorAll("[style]")].find(isWordSign)?.textContent?.trim() ?? "";
    const kind = /^\(?([\da-z]{1,4}|[ivxlcdm]+)[.)]/i.test(sign) ? "number" : "bullet";
    const children = this.blocksIn(el, around);
    if (!children.length) return [];
    const item: EditorItem = { type: "item", children };
    const start = kind === "number" ? Number(/^\d+/.exec(sign)?.[0] ?? 1) : 1;
    wordLevels.set(item, level);
    return [{ type: "list", kind, ...(start !== 1 && { start }), items: [item] }];
  }

  private table(el: Element, around: Around): EditorBlock[] {
    const before: EditorBlock[] = [];
    const rows: EditorInline[][][] = [];
    /** Cells that reach into rows below. */
    const taken = new Map<number, number>();
    const readRow = (row: Element, at: Around): void => {
      const cells: EditorInline[][] = [];
      const fill = () => { for (let left = taken.get(cells.length); left && this.spareCells-- > 0; left = taken.get(cells.length)) { taken.set(cells.length, left - 1); cells.push([]); } };
      for (const cell of row.children) {
        if (!/^T[DH]$/.test(cell.tagName) || isHidden(cell)) continue;
        fill();
        const [across, down] = [Math.min(numberIn(cell, "colspan") ?? 1, 1000), Math.min(numberIn(cell, "rowspan") ?? 1, 1000)];
        const line = lineOf(this.blocksIn(cell, { ...at, marks: marksIn(cell, at.marks), level: at.level + 1 }));
        for (let i = 0; i < across && (!i || this.spareCells-- > 0); i++) {
          if (down > 1) taken.set(cells.length, down - 1);
          cells.push(i ? [] : line);
        }
      }
      fill();
      if (cells.length) rows.push(cells);
    };
    const visit = (parent: Element, at: Around): void => {
      for (const child of parent.children) {
        if (LEFT_OUT.has(child.tagName) || isHidden(child)) continue;
        const inside: Around = { ...at, marks: marksIn(child, at.marks), level: at.level + 1 };
        if (child.tagName === "TR") readRow(child, inside);
        else if (/^T(HEAD|BODY|FOOT)$/.test(child.tagName)) visit(child, inside);
        else if (child.tagName === "CAPTION") addAll(before, this.blocksIn(child, inside));
      }
    };
    visit(el, around);
    // Rows and columns at the end that hold nothing, of which a spreadsheet has many.
    const isEmpty = (cells: EditorInline[][]) => cells.every((cell) => !cell.length);
    while (rows.length && isEmpty(rows.at(-1)!)) rows.pop();
    const columns = largest(rows.map((cells) => cells.findLastIndex((cell) => cell.length) + 1));
    if (!columns) return before;
    // One cell, or a table that only makes a layout, as in mails.
    if (columns === 1 && rows.length === 1) return [...before, { type: "paragraph", children: rows[0][0] }];
    return [...before, { type: "table", align: [], rows: rows.map((cells) => cells.slice(0, columns)) }];
  }
}

const orEmpty = (blocks: EditorBlock[]): EditorBlock[] => (blocks.length ? blocks : [{ type: "paragraph", children: [] }]);
const checkboxIn = (item: Element): boolean | undefined => {
  const box = item.querySelector("input[type=checkbox]");
  return box && box.closest("li") === item ? box.hasAttribute("checked") : undefined;
};
const withLink = (el: Element, marks: readonly EditorMark[]): readonly EditorMark[] => {
  const href = el.getAttribute("href")?.trim();
  // Without the page that it came from, a path leads nowhere.
  if (!href || !/^[a-z][\w+.-]*:|^\/\//i.test(href)) return marks;
  return [...marks.filter(({ type }) => type !== "link"), { type: "link", href }];
};
/** The line of a cell, which has no blocks in it. */
const lineOf = (blocks: readonly EditorBlock[]): EditorInline[] => {
  const lines = blocks.flatMap((block): EditorInline[][] => {
    switch (block.type) {
      case "paragraph": case "heading": return [block.children];
      case "quote": return [lineOf(block.children)];
      case "list": return block.items.map((item) => lineOf(item.children));
      case "table": return block.rows.map((cells) => cells.flatMap((cell, i) => (i && cell.length ? [textWith(" ", []), ...cell] : cell)));
      case "code": return [[{ type: "text", text: block.text.replace(/\n/g, " "), marks: [{ type: "code" }] }]];
      case "picture": return block.contentDescription ? [[{ type: "text", text: block.contentDescription }]] : [];
      default: return [];
    }
  }).filter((line) => line.length);
  return joinTexts(lines.flatMap((line, i) => (i ? [{ type: "lineBreak" } as const, ...line] : line)));
};

/** Spaces as a browser shows them: one between words, and none at the ends. An empty line begins a new paragraph. */
const paragraphsOf = (line: readonly EditorInline[]): EditorInline[][] => {
  const paragraphs: EditorInline[][] = [[]];
  let breaks = 0;
  let endsWithSpace = true;
  for (const node of line.flatMap((node): EditorInline[] => (node.type === "text" && node.text.includes("\n") ? node.text.split(/\r\n?|\n/).flatMap((text, i) => [...(i ? [{ type: "lineBreak" } as const] : []), { ...node, text }]) : [node]))) {
    if (node.type === "lineBreak") {
      breaks++;
      endsWithSpace = true;
      continue;
    }
    let text = node.text;
    if (endsWithSpace) text = text.replace(/^[ \t]+/, "");
    if (!text) continue;
    const isBlank = !text.replace(/[\s\u00a0]/g, "");
    if (isBlank && breaks) continue;
    if (breaks > 1 && paragraphs.at(-1)!.length) paragraphs.push([]);
    else if (breaks && paragraphs.at(-1)!.length) paragraphs.at(-1)!.push({ type: "lineBreak" });
    breaks = 0;
    // Links are underlined by the browser, and the programs that copy them say it once more.
    const marks = node.marks?.some(({ type }) => type === "link") ? node.marks.filter(({ type }) => type !== "underline") : node.marks ?? [];
    paragraphs.at(-1)!.push(textWith(text, marks));
    endsWithSpace = / $/.test(text);
  }
  return paragraphs.map((nodes) => {
    const joined = joinTexts(nodes);
    const last = joined.at(-1);
    if (last?.type === "text") joined[joined.length - 1] = { ...last, text: last.text.replace(/[ \t]+$/, "") };
    return joinTexts(joined);
  }).filter((nodes) => nodes.some((node) => node.type === "text" && node.text.replace(/[\s\u00a0]/g, "")));
};

/** Items of Word, which only have a number for their level. Everything else has none. */
const wordLevels = new WeakMap<EditorItem, number>();
/** Puts the items of Word that follow each other into one list, and deeper ones into the item before them. */
const joinLists = (blocks: EditorBlock[]): EditorBlock[] => {
  const joined: EditorBlock[] = [];
  let open: { list: EditorList; level: number }[] = [];
  for (const block of blocks) {
    const level = block.type === "list" ? wordLevels.get(block.items[0]) : undefined;
    if (block.type !== "list" || level === undefined) {
      open = [];
      joined.push(block);
      continue;
    }
    while (open.length && open.at(-1)!.level > level) open.pop();
    const last = open.at(-1);
    if (last?.level === level && last.list.kind === block.kind) {
      addAll(last.list.items, block.items);
      continue;
    }
    if (last?.level === level) open.pop();
    const parent = open.at(-1)?.list.items.at(-1);
    if (parent) parent.children.push(block);
    else joined.push(block);
    open.push({ list: block, level });
  }
  return joined;
};

/** Trusted Types ask for a name for everybody who reads HTML. What comes out of here is never put on the page. */
const parse = (html: string): Document => {
  if (typeof DOMParser === "undefined") throw new Error("documentFromHtml() reads HTML with the parser of the browser. On a server, give it a document from a parser of your choice.");
  const types = (globalThis as { trustedTypes?: { createPolicy(name: string, rules: { createHTML(html: string): string }): { createHTML(html: string): string } } }).trustedTypes;
  policy ??= types?.createPolicy("compose-typescript-editor", { createHTML: (given) => given });
  return new DOMParser().parseFromString(policy ? policy.createHTML(html) : html, "text/html");
};
let policy: { createHTML(html: string): string } | undefined;

/** What was read, before it is checked. */
export const blocksFromHtml = (html: string | ParentNode, options: ReadHtmlOptions = {}): EditorBlock[] => {
  const root = typeof html === "string" ? parse(html).body : html;
  return new HtmlReader(options).blocksIn(root, { marks: [], isPre: false, level: 0 });
};
/**
 * HTML from anywhere as a document: what an editor does with everything that is pasted. Scripts, styles, classes, events, forms, frames, and hidden parts
 * are left out, and only the kinds of text that a document knows remain. The HTML is read by a parser that runs and loads nothing.
 *
 * For a browser. On a server, give it the `body` of a document that a parser of your choice has made.
 */
export const documentFromHtml = (html: string | ParentNode, options?: ReadHtmlOptions): EditorDocument => readDocument(documentOf(blocksFromHtml(html, options)), options).document;
