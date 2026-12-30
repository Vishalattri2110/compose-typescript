/*
 * The rules for how lines become blocks follow those of commonmark.js, changed and with tables and limits.
 * commonmark.js: Copyright (c) 2014, John MacFarlane. BSD-2-Clause, see NOTICE.
 */
import type { EntityLookup, MarkdownAlign } from "../nodes.ts";
import { isBlank, isSpaceOrTab, trimEnd, trimSpaces, unescape } from "./characters.ts";
import { htmlBlockEnd } from "./html-tags.ts";
import { readDefinitions, type Definition } from "./link-parts.ts";

export type OpenBlockType = "document" | "quote" | "list" | "item" | "paragraph" | "heading" | "code" | "html" | "divider" | "table" | "definitions";

/** One block while lines are added to it. */
export class OpenBlock {
  children: OpenBlock[] = [];
  isOpen = true;
  lines: string[] = [];
  lastLine: number;
  /** For headings, and for `=` and `-` below a text. */
  level = 0;
  /** What follows three backticks, null for code that is only indented. */
  info: string | null = null;
  fence = { sign: "", length: 0, indent: 0 };
  htmlEnd: RegExp | null = null;
  marker: Marker | null = null;
  isLoose = false;
  align: MarkdownAlign[] = [];
  rows: string[][] = [];

  constructor(readonly type: OpenBlockType, readonly parent: OpenBlock | null, readonly firstLine: number, readonly depth: number) {
    this.lastLine = firstLine;
  }
  get lastChild(): OpenBlock | undefined {
    return this.children[this.children.length - 1];
  }
}
interface Marker {
  /** "-", "*", "+", "." or ")". Another one begins another list. */
  sign: string;
  number: number | null;
  /** How far the content of the item is from the start of the line. */
  indent: number;
}

export interface BlockContext {
  entities: EntityLookup;
  maxDepth: number;
  define: (label: string, definition: Definition, block: OpenBlock) => void;
  onTooDeep: () => void;
  /** Asks for room for the cells of one more row, in the table or for the paragraph that would become one. */
  takeCells: (count: number, block: OpenBlock) => boolean;
}

const HEADING = /^#{1,6}(?=[ \t]|$)/;
const UNDERLINE = /^(?:=+|-+)[ \t]*$/;
const BULLET = /^[*+-](?=[ \t]|$)/;
const NUMBER = /^(\d{1,9})([.)])(?=[ \t]|$)/;
const BELOW_HEAD = /^[-:| \t]+$/;
const CAN_BEGIN = /[#`~*+_=<>\d|:-]/;
const CODE_INDENT = 4;

type Begun = "holder" | "text" | "line" | false;

/** Three or more of the same sign, with nothing but spaces between them. */
const isDivider = (rest: string): boolean => {
  const sign = rest[0];
  if (sign !== "*" && sign !== "-" && sign !== "_") return false;
  let count = 0;
  for (let at = 0; at < rest.length; at++) {
    if (rest[at] === sign) count++;
    else if (!isSpaceOrTab(rest.charCodeAt(at))) return false;
  }
  return count >= 3;
};

/**
 * How many signs begin a block of code, or 0. After backticks there are no more of them in that line, or it is code in a text. As one regular
 * expression, this would look through the rest again for every length of the signs.
 */
const fenceLength = (rest: string): number => {
  const sign = rest[0];
  let length = 0;
  while (rest[length] === sign) length++;
  return length < 3 || (sign === "`" && rest.includes("`", length)) ? 0 : length;
};

/** The cells of a row. A `|` after a backslash is part of the text. */
const cellsOf = (line: string): string[] => {
  const cells: string[] = [];
  let cell = "";
  let start = 0;
  for (let at = line.indexOf("|"); at >= 0; at = line.indexOf("|", at + 1)) {
    if (line[at - 1] === "\\") {
      cell += line.slice(start, at - 1);
      start = at;
      continue;
    }
    cells.push(cell + line.slice(start, at));
    cell = "";
    start = at + 1;
  }
  cells.push(cell + line.slice(start));
  if (isBlank(cells[0])) cells.shift();
  if (cells.length && isBlank(cells[cells.length - 1])) cells.pop();
  return cells.map(trimSpaces);
};
const alignmentsOf = (line: string): MarkdownAlign[] | null => {
  const marks = cellsOf(line);
  if (!marks.length || !marks.every((mark) => /^:?-+:?$/.test(mark))) return null;
  return marks.map((mark) => (mark.endsWith(":") ? (mark.startsWith(":") ? "center" : "end") : mark.startsWith(":") ? "start" : null));
};

const holdsBlocks = (type: OpenBlockType): boolean => type === "document" || type === "quote" || type === "item";
const canHold = (block: OpenBlock, type: OpenBlockType): boolean => (type === "item" ? block.type === "list" : holdsBlocks(block.type));

/** Reads one line after the other. */
export class BlockParser {
  readonly root = new OpenBlock("document", null, 0, 0);
  /** The innermost block that is open. */
  private tip = this.root;
  private lineNumber = -1;
  private line = "";
  /** Where reading is: the letter, and the column, which differ after a tab. */
  private at = 0;
  private column = 0;
  private isInTab = false;
  /** The next letter that is no space. */
  private textAt = 0;
  private textColumn = 0;
  private indent = 0;
  private isBlank = false;
  /** The last block that goes on in this line, and whether those inside of it that do not are closed. */
  private matched = this.root;
  private isMatched = true;
  /** A second empty line does nothing, and a list with a hundred levels would look at each of them. */
  private wasBlank = false;

  constructor(private readonly context: BlockContext) {}

  private get isIndented(): boolean {
    return this.indent >= CODE_INDENT;
  }
  private get rest(): string {
    return this.line.slice(this.textAt);
  }

  add(line: string): void {
    const isEmpty = isBlank(line);
    const changesNothing = isEmpty && this.wasBlank && this.tip.type !== "code" && this.tip.type !== "html";
    this.wasBlank = isEmpty;
    if (changesNothing) return void this.lineNumber++;
    this.line = line.includes("\0") ? line.replaceAll("\0", "\ufffd") : line;
    this.lineNumber++;
    this.at = this.column = 0;
    this.isInTab = false;

    // Which of the open blocks go on in this line.
    let block = this.root;
    for (let child = block.lastChild; child?.isOpen; child = block.lastChild) {
      this.findText();
      const goesOn = this.continues(child);
      if (goesOn === "done") return;
      if (!goesOn) break;
      block = child;
    }
    this.matched = block;
    this.isMatched = block === this.tip;

    let takesText = block.type === "code" || block.type === "html";
    while (!takesText) {
      this.findText();
      if (!this.isIndented && !CAN_BEGIN.test(this.line[this.textAt] ?? "")) break;
      const begun = this.begin(block);
      if (begun === "line") return;
      if (!begun) break;
      block = this.tip;
      takesText = begun === "text";
    }

    // Text goes on with the paragraph before it, even without the ">" or the space in front.
    if (!this.isMatched && !this.isBlank && this.tip.type === "paragraph") return this.addText(this.tip);
    this.closeUnmatched();
    if (takesText) {
      this.addCode(block);
      if (block.htmlEnd?.test(this.line.slice(this.at))) this.close(block, this.lineNumber);
    } else if (this.isBlank) return;
    else if (block.type === "table") this.addRow(block);
    else this.addText(block.type === "paragraph" ? block : this.open("paragraph"));
  }

  end(): void {
    while (this.tip !== this.root) this.close(this.tip, this.lineNumber);
  }

  private findText(): void {
    let { at, column } = this;
    for (; ; at++) {
      const code = this.line.charCodeAt(at);
      if (code === 32) column++;
      else if (code === 9) column += 4 - (column % 4);
      else break;
    }
    this.isBlank = at >= this.line.length;
    this.textAt = at;
    this.textColumn = column;
    this.indent = column - this.column;
  }
  private skipToText(): void {
    this.at = this.textAt;
    this.column = this.textColumn;
    this.isInTab = false;
  }
  private skipLetters(count: number): void {
    this.at += count;
    this.column += count;
    this.isInTab = false;
  }
  /** A tab can be wider than what is asked for. The rest of it then belongs to the content. */
  private skipColumns(count: number): void {
    let left = count;
    while (left > 0 && this.at < this.line.length) {
      const width = this.line.charCodeAt(this.at) === 9 ? 4 - (this.column % 4) : 1;
      this.isInTab = width > left;
      this.column += Math.min(width, left);
      if (!this.isInTab) this.at++;
      left -= width;
    }
  }
  private skipOneSpace(): void {
    if (isSpaceOrTab(this.line.charCodeAt(this.at))) this.skipColumns(1);
  }

  private continues(block: OpenBlock): boolean | "done" {
    switch (block.type) {
      case "list": return true;
      case "quote":
        if (this.isIndented || this.line[this.textAt] !== ">") return false;
        this.skipToText();
        this.skipLetters(1);
        this.skipOneSpace();
        return true;
      case "item":
        if (this.isBlank) {
          // An item that begins with an empty line can have only one.
          if (!block.children.length) return false;
          this.skipToText();
          return true;
        }
        if (this.indent < block.marker!.indent) return false;
        this.skipColumns(block.marker!.indent);
        return true;
      case "code": return this.continuesCode(block);
      case "html": return !(this.isBlank && !block.htmlEnd);
      case "paragraph": case "table": return !this.isBlank;
      default: return false;
    }
  }
  private continuesCode(block: OpenBlock): boolean | "done" {
    if (block.info === null) {
      if (this.isIndented) this.skipColumns(CODE_INDENT);
      else if (this.isBlank) this.skipToText();
      else return false;
      return true;
    }
    const { sign, length, indent } = block.fence;
    if (!this.isIndented && this.line[this.textAt] === sign) {
      let end = this.textAt;
      while (this.line[end] === sign) end++;
      if (end - this.textAt >= length && isBlank(this.line.slice(end))) {
        this.close(block, this.lineNumber);
        return "done";
      }
    }
    for (let i = 0; i < indent && isSpaceOrTab(this.line.charCodeAt(this.at)); i++) this.skipColumns(1);
    return true;
  }

  /** Begins a block when the line has the sign of one: one that holds others, one whose text begins in this line, or one that takes the whole line. */
  private begin(block: OpenBlock): Begun {
    if (this.isIndented) {
      if (this.tip.type === "paragraph" || this.isBlank) return false;
      this.skipColumns(CODE_INDENT);
      this.closeUnmatched();
      this.open("code");
      return "text";
    }
    const { rest } = this;
    const sign = rest[0];
    if (sign === ">") return this.beginQuote(block);
    if (sign === "#") return this.beginHeading(rest);
    if (sign === "`" || sign === "~") return this.beginFence(rest);
    if (sign === "<") return this.beginHtml(rest, block);
    if ((sign === "=" || sign === "-") && block.type === "paragraph" && UNDERLINE.test(rest) && this.underline(block, sign === "=" ? 1 : 2)) return "line";
    if (isDivider(rest)) {
      this.closeUnmatched();
      this.open("divider");
      return "line";
    }
    return this.beginItem(rest, block) || (block.type === "paragraph" && this.beginTable(rest, block) && "line");
  }

  private canGoDeeper(block: OpenBlock): boolean {
    if (block.depth < this.context.maxDepth) return true;
    this.context.onTooDeep();
    return false;
  }
  private beginQuote(block: OpenBlock): Begun {
    if (!this.canGoDeeper(block)) return false;
    this.closeUnmatched();
    this.skipToText();
    this.skipLetters(1);
    this.skipOneSpace();
    this.open("quote");
    return "holder";
  }
  private beginHeading(rest: string): Begun {
    const signs = HEADING.exec(rest)?.[0].length;
    if (!signs) return false;
    this.closeUnmatched();
    const heading = this.open("heading");
    heading.level = signs;
    // "# Title ##" ends with signs that are not shown.
    let text = trimEnd(rest.slice(signs));
    let end = text.length;
    while (text[end - 1] === "#") end--;
    if (end === 0 || isSpaceOrTab(text.charCodeAt(end - 1))) text = text.slice(0, end);
    heading.lines.push(trimSpaces(text));
    return "line";
  }
  private beginFence(rest: string): Begun {
    const length = fenceLength(rest);
    if (!length) return false;
    this.closeUnmatched();
    const code = this.open("code");
    code.info = unescape(trimSpaces(rest.slice(length)), this.context.entities);
    code.fence = { sign: rest[0], length, indent: this.indent };
    return "line";
  }
  private beginHtml(rest: string, block: OpenBlock): Begun {
    const isInText = block.type === "paragraph" || block.type === "table" || this.tip.type === "paragraph";
    const end = htmlBlockEnd(rest, !isInText);
    if (end === undefined) return false;
    this.closeUnmatched();
    this.open("html").htmlEnd = end;
    return "text";
  }
  /** Makes a heading of the paragraph above. Not when that has only definitions. */
  private underline(paragraph: OpenBlock, level: number): boolean {
    this.takeDefinitions(paragraph);
    if (!paragraph.lines.length) return false;
    const heading = new OpenBlock("heading", paragraph.parent, paragraph.firstLine, paragraph.depth);
    heading.level = level;
    heading.lines = [paragraph.lines.join("\n")];
    paragraph.parent!.children.splice(-1, 1, heading);
    this.tip = heading;
    return true;
  }

  private beginItem(rest: string, block: OpenBlock): Begun {
    const bullet = BULLET.exec(rest);
    const number = bullet ? null : NUMBER.exec(rest);
    const found = bullet ?? number;
    if (!found) return false;
    const width = found[0].length;
    // In the middle of a text, "2024." at the start of a line is no list.
    if (block.type === "paragraph" && ((number && Number(number[1]) !== 1) || isBlank(rest.slice(width)))) return false;
    if (!this.canGoDeeper(block)) return false;
    this.closeUnmatched();
    const markerIndent = this.indent;
    this.skipToText();
    this.skipLetters(width);
    const [at, column, isInTab] = [this.at, this.column, this.isInTab];
    while (this.column - column < 5 && isSpaceOrTab(this.line.charCodeAt(this.at))) this.skipColumns(1);
    let spaces = this.column - column;
    if (spaces < 1 || spaces >= 5 || this.at >= this.line.length) {
      // The content is code, or begins in the next line.
      spaces = 1;
      [this.at, this.column, this.isInTab] = [at, column, isInTab];
      this.skipOneSpace();
    }
    const marker: Marker = { sign: number ? number[2] : found[0], number: number ? Number(number[1]) : null, indent: markerIndent + width + spaces };
    let list = this.tip;
    if (list.type !== "list" || list.marker!.sign !== marker.sign) {
      list = this.open("list");
      list.marker = marker;
    }
    this.open("item").marker = marker;
    return "holder";
  }

  private beginTable(rest: string, paragraph: OpenBlock): boolean {
    if (!BELOW_HEAD.test(rest)) return false;
    const head = paragraph.lines[paragraph.lines.length - 1];
    const align = head?.includes("|") && alignmentsOf(rest);
    if (!align) return false;
    const cells = cellsOf(head);
    if (cells.length !== align.length || !this.context.takeCells(align.length, paragraph)) return false;
    paragraph.lines.pop();
    const { parent } = paragraph;
    const line = this.lineNumber - 1;
    if (paragraph.lines.length) this.close(paragraph, line - 1);
    else parent!.children.pop();
    this.tip = parent!;
    const table = new OpenBlock("table", parent, line, parent!.depth);
    parent!.children.push(table);
    this.tip = table;
    table.align = align;
    table.rows.push(cells);
    return true;
  }
  private addRow(table: OpenBlock): void {
    const { length } = table.align;
    if (!this.context.takeCells(length, table)) {
      this.close(table, this.lineNumber - 1);
      return this.addText(this.open("paragraph"));
    }
    const cells = cellsOf(this.rest).slice(0, length);
    while (cells.length < length) cells.push("");
    table.rows.push(cells);
  }

  private addText(paragraph: OpenBlock): void {
    this.findText();
    paragraph.lines.push(this.line.slice(this.textAt));
  }
  private addCode(block: OpenBlock): void {
    // What is left of a tab are spaces.
    block.lines.push(this.isInTab ? " ".repeat(4 - (this.column % 4)) + this.line.slice(this.at + 1) : this.line.slice(this.at));
  }

  private open(type: OpenBlockType): OpenBlock {
    while (!canHold(this.tip, type)) this.close(this.tip, this.lineNumber - 1);
    const block = new OpenBlock(type, this.tip, this.lineNumber, this.tip.depth + (holdsBlocks(type) ? 1 : 0));
    this.tip.children.push(block);
    return (this.tip = block);
  }
  private closeUnmatched(): void {
    if (this.isMatched) return;
    while (this.tip !== this.matched) this.close(this.tip, this.lineNumber - 1);
    this.isMatched = true;
  }

  private close(block: OpenBlock, lastLine: number): void {
    block.isOpen = false;
    block.lastLine = lastLine;
    this.tip = block.parent!;
    if (block.type === "paragraph") {
      this.takeDefinitions(block);
      if (!block.lines.length) block.parent!.children.splice(-1, 1, this.asDefinitions(block));
    } else if (block.type === "code" && block.info === null) {
      while (isBlank(block.lines[block.lines.length - 1])) block.lines.pop();
      block.lastLine = block.firstLine + block.lines.length - 1;
    } else if (block.type === "item") block.lastLine = block.lastChild?.lastLine ?? block.firstLine;
    else if (block.type === "list") {
      block.lastLine = block.lastChild!.lastLine;
      block.isLoose = hasGaps(block.children) || block.children.some((item) => hasGaps(item.children));
    }
  }
  /** Keeps the place, for lists with empty lines and for texts that grow. */
  private asDefinitions(paragraph: OpenBlock): OpenBlock {
    const block = new OpenBlock("definitions", paragraph.parent, paragraph.firstLine, paragraph.depth);
    block.isOpen = false;
    block.lastLine = paragraph.lastLine;
    return block;
  }
  private takeDefinitions(paragraph: OpenBlock): void {
    if (paragraph.lines[0]?.[0] !== "[") return;
    const text = paragraph.lines.join("\n");
    const end = readDefinitions(text, this.context.entities, (label, definition) => this.context.define(label, definition, paragraph));
    if (!end) return;
    const rest = text.slice(end);
    paragraph.lines = rest ? rest.split("\n") : [];
  }
}

/** An empty line between two of them. */
const hasGaps = (blocks: OpenBlock[]): boolean => blocks.some((block, i) => i > 0 && blocks[i - 1].lastLine < block.firstLine - 1);
