import { IMAGE_SCHEMES, isAllowedAddress, MARKDOWN_SCHEMES } from "../../markdown/content/safe-addresses.ts";
import { addAll, largest } from "./large-lists.ts";
import { joinTexts, linesOf, MARK_NAMES, sortMarks } from "./marks.ts";
import {
  documentOf, DOCUMENT_VERSION, type EditorAlign, type EditorBlock, type EditorDocument, type EditorHeadingLevel, type EditorInline, type EditorItem, type EditorMark, type EditorMarkName,
} from "./nodes.ts";

/** So a text from a stranger cannot keep the server or the browser busy. */
export interface EditorLimits {
  /** Letters that are read. The rest is left out. Default: 2,000,000, which is about 700 pages */
  maxLength?: number;
  /** Quotes and lists inside of each other. The text of deeper ones is kept, without its form. Default: 50 */
  maxDepth?: number;
  /** Blocks, items, cells, and parts of a line with a look of their own. The rest is left out. Default: 200,000 */
  maxNodes?: number;
}
export interface ReadDocumentOptions extends EditorLimits {
  /** What an address of a link may begin with. The text of any other link stays, without a link. Default: http, https, mailto, and tel */
  schemes?: readonly string[];
}
/**
 * What was not as it should be. After "length" and "nodes" text is missing, and after "unreadable" all of it. After the others the text is complete:
 * "version" is a text from a newer editor, "unknown" something that this one does not know, "depth" is about `maxDepth`, and "address" about a link or a
 * picture whose address is not allowed.
 */
export type DocumentProblem = "unreadable" | "version" | "unknown" | "address" | "length" | "depth" | "nodes";
export interface ReadDocument {
  document: EditorDocument;
  /** Empty for everything that an editor has written. */
  problems: DocumentProblem[];
}

const MAX_ADDRESS = 8000;
const MAX_TITLE = 1000;
const LANGUAGE = /^[\w+#.-]{1,40}$/;
/** Nobody can type these, and some of them break JSON, XML, or databases. */
const CONTROLS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\ufffe\uffff]/g;
/** Characters that need two halves, and halves that are alone. */
const HALVES = /[\ud800-\udbff][\udc00-\udfff]|[\ud800-\udfff]/g;
export const cleanText = (text: string): string => text.replace(CONTROLS, "").replace(HALVES, (found) => (found.length === 2 ? found : "\ufffd"));

/** Only what the object itself has: nothing that somebody has put into Object.prototype, or into the prototype of this one. */
const field = (node: object, name: string): unknown => (Object.hasOwn(node, name) ? (node as Record<string, unknown>)[name] : undefined);
const isObject = (value: unknown): value is object => typeof value === "object" && value !== null && !Array.isArray(value);
const sizeOf = (value: unknown): number | undefined => (typeof value === "number" && value >= 1 && value <= 100_000 ? Math.round(value) : undefined);
const alignOf = (value: unknown): EditorAlign => (value === "start" || value === "center" || value === "end" ? value : null);

/** Makes everything anew from the names that it knows, so nothing else can come through. */
class DocumentReader {
  readonly problems = new Set<DocumentProblem>();
  private lettersLeft: number;
  private nodesLeft: number;
  private readonly maxDepth: number;
  private readonly schemes: readonly string[];

  constructor({ maxLength = 2_000_000, maxDepth = 50, maxNodes = 200_000, schemes = MARKDOWN_SCHEMES }: ReadDocumentOptions) {
    [this.lettersLeft, this.maxDepth, this.nodesLeft, this.schemes] = [maxLength, maxDepth, maxNodes, schemes];
  }

  /** The objects in a list, one after the other, so a list with a million entries costs no more than the limit allows. */
  private *list(value: unknown): Generator<object> {
    if (value !== undefined && !Array.isArray(value)) this.unknown(null);
    for (const node of Array.isArray(value) ? value : []) {
      if (!this.takeNode()) return;
      if (isObject(node)) yield node;
      else this.unknown(null);
    }
  }
  private unknown<T>(result: T): T {
    this.problems.add("unknown");
    return result;
  }
  private takeNode(): boolean {
    if (this.nodesLeft > 0) return Boolean(this.nodesLeft--);
    this.problems.add("nodes");
    return false;
  }
  private takeText(value: unknown): string {
    if (typeof value !== "string") return value === undefined ? "" : this.unknown("");
    if (value.length > this.lettersLeft) this.problems.add("length");
    const text = cleanText(value.slice(0, this.lettersLeft));
    this.lettersLeft -= text.length;
    return text;
  }
  private isAddress(value: unknown, schemes: readonly string[]): value is string {
    if (typeof value === "string" && value.trim() && value.length <= MAX_ADDRESS && isAllowedAddress(value, schemes)) return true;
    this.problems.add("address");
    return false;
  }

  private marks(value: unknown): EditorMark[] {
    const marks = new Map<string, EditorMark>();
    // More than there are kinds of marks says the same twice.
    for (const mark of (Array.isArray(value) ? value.slice(0, 20) : []).filter(isObject)) {
      const type = field(mark, "type");
      if (MARK_NAMES.includes(type as EditorMarkName)) marks.set(type as string, { type: type as EditorMarkName });
      else if (type !== "link") this.unknown(null);
      else {
        const [href, title] = [field(mark, "href"), field(mark, "title")];
        if (this.isAddress(href, this.schemes)) marks.set("link", { type: "link", href: cleanText(href), ...(typeof title === "string" && title && { title: cleanText(title.slice(0, MAX_TITLE)) }) });
      }
    }
    return sortMarks([...marks.values()]);
  }
  private inlines(value: unknown): EditorInline[] {
    const nodes: EditorInline[] = [];
    for (const node of this.list(value)) {
      const type = field(node, "type");
      if (type === "lineBreak") nodes.push({ type: "lineBreak" });
      else if (type === "text") addAll(nodes, linesOf(this.takeText(field(node, "text")), this.marks(field(node, "marks"))));
      // Something newer, such as the name of a person: what can be read of it stays.
      else addAll(nodes, linesOf(this.unknown(this.wordsIn(node))));
    }
    return joinTexts(nodes);
  }
  /** All that can be read in something that this version does not know. Without recursion, because it can be nested as deep as somebody likes. */
  private wordsIn(node: object): string {
    let words = "";
    const waiting: unknown[] = [node];
    while (waiting.length) {
      const next = waiting.pop();
      if (next === "\n") words += words && !words.endsWith("\n") ? "\n" : "";
      else if (Array.isArray(next)) for (let i = next.length - 1; i >= 0; i--) waiting.push(next[i]);
      else if (isObject(next)) {
        const text = field(next, "text");
        if (text !== undefined) words += this.takeText(text);
        // The words of two blocks do not run into each other, while those of one line belong together.
        const isLine = ["text", "lineBreak"].includes(field(next, "type") as string);
        waiting.push(...(isLine ? [] : ["\n"]), field(next, "contentDescription") === undefined ? undefined : { type: "text", text: field(next, "contentDescription") }, field(next, "rows"), field(next, "items"), field(next, "children"));
      }
    }
    return words.replace(/\n+$/, "");
  }
  private asParagraph(text: string): EditorBlock[] {
    return text ? [{ type: "paragraph", children: linesOf(text) }] : [];
  }

  blocks(value: unknown, depth = 0): EditorBlock[] {
    const blocks: EditorBlock[] = [];
    for (const node of this.list(value)) addAll(blocks, this.block(node, depth));
    return blocks;
  }
  /** What has to have something in it gets an empty paragraph. */
  private inside(value: unknown, depth: number): EditorBlock[] {
    const blocks = this.blocks(value, depth + 1);
    return blocks.length ? blocks : [{ type: "paragraph", children: [] }];
  }
  private block(node: object, depth: number): EditorBlock[] {
    const type = field(node, "type");
    if (depth >= this.maxDepth && (type === "quote" || type === "list")) {
      this.problems.add("depth");
      return this.asParagraph(this.wordsIn(node));
    }
    switch (type) {
      case "paragraph": return [{ type, children: this.inlines(field(node, "children")) }];
      case "heading": {
        const [level, children] = [field(node, "level"), this.inlines(field(node, "children"))];
        if (!Number.isInteger(level) || (level as number) < 1 || (level as number) > 6) return this.unknown([{ type: "paragraph", children }]);
        return [{ type, level: level as EditorHeadingLevel, children }];
      }
      case "quote": return [{ type, children: this.inside(field(node, "children"), depth) }];
      case "list": return this.listBlock(node, depth);
      case "code": {
        const language = field(node, "language");
        return [{ type, text: this.takeText(field(node, "text")).replace(/\r\n?/g, "\n"), ...(typeof language === "string" && LANGUAGE.test(language) && { language }) }];
      }
      case "divider": return [{ type }];
      case "picture": {
        const [src, contentDescription] = [field(node, "src"), this.takeText(field(node, "contentDescription"))];
        if (!this.isAddress(src, IMAGE_SCHEMES)) return this.asParagraph(contentDescription);
        const [width, height] = [sizeOf(field(node, "width")), sizeOf(field(node, "height"))];
        return [{ type, src: cleanText(src), contentDescription, ...(width && height && { width, height }) }];
      }
      case "table": return this.table(node);
      default: return this.asParagraph(this.unknown(this.wordsIn(node)));
    }
  }
  private listBlock(node: object, depth: number): EditorBlock[] {
    const [given, start] = [field(node, "kind"), field(node, "start")];
    const kind = given === "number" || given === "task" || given === "bullet" ? given : this.unknown("bullet" as const);
    const items: EditorItem[] = [];
    for (const item of this.list(field(node, "items"))) {
      items.push({ type: "item", ...(kind === "task" && { isChecked: field(item, "isChecked") === true }), children: this.inside(field(item, "children"), depth) });
    }
    if (!items.length) return [];
    return [{ type: "list", kind, ...(kind === "number" && Number.isInteger(start) && start !== 1 && (start as number) >= 0 && (start as number) < 1e9 && { start: start as number }), items }];
  }
  private table(node: object): EditorBlock[] {
    const [given, align] = [field(node, "rows"), field(node, "align")];
    const rows: EditorInline[][][] = [];
    for (const row of Array.isArray(given) ? given : []) {
      if (!this.nodesLeft) break;
      const cells: EditorInline[][] = [];
      for (const cell of Array.isArray(row) ? row : this.unknown([])) {
        if (!this.takeNode()) break;
        cells.push(this.inlines(cell));
      }
      if (cells.length) rows.push(cells);
    }
    const columns = largest(rows.map((cells) => cells.length));
    // A short row in front of a long one would become many cells.
    const missing = rows.reduce((sum, cells) => sum + columns - cells.length, 0);
    if (!columns) return [];
    if (missing > this.nodesLeft) {
      this.problems.add("nodes");
      return rows.flatMap((cells) => cells.filter((cell) => cell.length).map((children) => ({ type: "paragraph" as const, children })));
    }
    this.nodesLeft -= missing;
    return [{
      type: "table", align: Array.from({ length: columns }, (_, column) => alignOf(Array.isArray(align) ? align[column] : null)),
      rows: rows.map((cells) => [...cells, ...Array.from({ length: columns - cells.length }, () => [])]),
    }];
  }
}

const parsed = (saved: unknown): unknown => {
  if (typeof saved !== "string") return saved;
  try {
    return JSON.parse(saved);
  } catch {
    return undefined;
  }
};
const isNothing = (saved: unknown): boolean => saved === null || saved === undefined || (typeof saved === "string" && !saved.trim());

/** Read by this very code, so it does not have to be looked at again. */
const checked = new WeakSet<EditorDocument>();
export const markChecked = (document: EditorDocument): EditorDocument => {
  checked.add(document);
  return document;
};

/**
 * Reads a saved text, from a database or from anywhere else, as an object or as JSON. It never trusts it and never fails: what is not part of the format is
 * left out, while its text stays wherever there is one. Nothing at all is an empty document.
 *
 *   const { document, problems } = readDocument(row.body);
 */
export const readDocument = (saved: unknown, options: ReadDocumentOptions = {}): ReadDocument => {
  if (isNothing(saved)) return { document: markChecked(documentOf([])), problems: [] };
  const given = parsed(saved);
  if (!isObject(given) || field(given, "type") !== "document" || !Array.isArray(field(given, "children"))) return { document: markChecked(documentOf([])), problems: ["unreadable"] };
  const reader = new DocumentReader(options);
  if (field(given, "version") !== DOCUMENT_VERSION) reader.problems.add("version");
  const blocks = reader.blocks(field(given, "children"));
  const document = markChecked(documentOf(isBlank(blocks) ? [] : blocks));
  return { document, problems: [...reader.problems] };
};

/** The same document when it was read before, and a checked one otherwise. For what is shown or edited, so nobody can forget to read it first. */
export const checkedDocument = (document: EditorDocument, options?: ReadDocumentOptions): EditorDocument => (checked.has(document) ? document : readDocument(document, options).document);

/** One paragraph without a letter is what an empty editor holds. */
export const isBlank = (blocks: readonly EditorBlock[]): boolean => blocks.length === 0 || (blocks.length === 1 && blocks[0].type === "paragraph" && blocks[0].children.length === 0);
