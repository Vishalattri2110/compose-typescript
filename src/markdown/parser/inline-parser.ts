/*
 * The algorithm for emphasis and links follows the one that CommonMark describes, and that commonmark.js has.
 * commonmark.js: Copyright (c) 2014, John MacFarlane. BSD-2-Clause, see NOTICE.
 */
import type { EntityLookup, MarkdownInline } from "../nodes.ts";
import { AddressFinder, linkEmails } from "./bare-addresses.ts";
import { decodeEntity, ENTITY_HERE, isEscapable, isPunctuation, isWhitespace, trimEnd } from "./characters.ts";
import { HtmlScanner } from "./html-tags.ts";
import { labelEnd, labelOf, readDestination, skipSpace, TitleReader, type Definition } from "./link-parts.ts";
import { textOf } from "../text-of.ts";
import { withoutUnfinishedEnd } from "./unfinished.ts";

export interface InlineContext {
  entities: EntityLookup;
  linksAddresses: boolean;
  maxDepth: number;
  /** The definition with this label, or undefined when there is none, or when too much came from definitions already. */
  define: (label: string) => Definition | undefined;
  /** Marks inside of each other were more than `maxDepth`. */
  onTooDeep: () => void;
}

/** One piece of the text while it is read. Marks around it are found later, so the pieces are linked. */
class Piece {
  previous: Piece | null = null;
  next: Piece | null = null;
  constructor(public text: string, public node: MarkdownInline | null = null, public depth = 0) {}
}
interface Delimiter {
  sign: string;
  at: number;
  piece: Piece;
  /** How many there were, and how many are not used yet. */
  length: number;
  left: number;
  canOpen: boolean;
  canClose: boolean;
  /** Not after a letter, so it can only be the beginning of something. */
  isClear: boolean;
  previous: Delimiter | null;
  next: Delimiter | null;
}
interface Bracket {
  piece: Piece;
  isImage: boolean;
  /** Where its text begins. */
  at: number;
  delimiter: Delimiter | null;
  /** Another bracket was opened in it, so its text is no label. */
  hasBrackets: boolean;
  bareLinks: number;
}

const PLAIN = /[^\n`[\]\\!<&*_~:]+/y;
const TICKS = /`+/y;
const AUTOLINK = /<([a-zA-Z][a-zA-Z\d.+-]{1,31}:[^<>\x00-\x20]*)>/y;
const EMAIL_LINK = /<([\w.!#$%&'*+/=?^`{|}~-]+@[a-zA-Z\d](?:[a-zA-Z\d-]{0,61}[a-zA-Z\d])?(?:\.[a-zA-Z\d](?:[a-zA-Z\d-]{0,61}[a-zA-Z\d])?)*)>/y;
/** Of a note, as in "[12]" or "[^1]", or of a checkbox. */
const NO_LINK = /^[\d\sxX^]*$/;
const SCHEME_BEFORE = /(?:https?|ftp)$/i;

class InlineParser {
  private at = 0;
  private first: Piece | null = null;
  private last: Piece | null = null;
  private delimiters: Delimiter | null = null;
  private readonly brackets: Bracket[] = [];
  /** Brackets below this place are around a link already, so they are no links. */
  private closedBelow = 0;
  /** Where backticks begin, by how many they are. */
  private ticks: Map<number, number[]> | null = null;
  private www = -1;
  private plainEnd = 0;
  private isTooDeep = false;
  /** Links that are only an address. Inside of a real link they are its text. */
  private readonly bare = new Set<MarkdownInline>();
  private readonly html: HtmlScanner;
  private readonly titles: TitleReader;
  private readonly addresses: AddressFinder;

  constructor(private readonly text: string, private readonly context: InlineContext, private readonly isGrowing: boolean) {
    this.html = new HtmlScanner(text);
    this.titles = new TitleReader(text, context.entities);
    this.addresses = new AddressFinder(text);
  }

  parse(): MarkdownInline[] {
    const { text } = this;
    while (this.at < text.length) this.step(text[this.at]);
    if (this.isGrowing) this.closeBrackets();
    this.pairDelimiters(null);
    if (this.isGrowing) this.closeDelimiters();
    // Before something that waits there may be a space.
    if (this.isGrowing && this.last && !this.last.node) this.last.text = this.last.text.trimEnd();
    return this.finish(this.first, null).nodes;
  }

  private step(character: string): void {
    switch (character) {
      case "\n": return this.lineBreak();
      case "`": return this.code();
      case "\\": return this.escape();
      case "*": case "_": case "~": return this.delimiter(character);
      case "[": return this.openBracket(false);
      case "!": return this.text[this.at + 1] === "[" ? this.openBracket(true) : this.literal(1);
      case "]": return this.closeBracket();
      case "<": return this.angle();
      case "&": return this.entity();
      case ":": return this.colon();
      default: return this.plain();
    }
  }

  private add(piece: Piece): Piece {
    piece.previous = this.last;
    if (this.last) this.last.next = piece;
    else this.first = piece;
    return (this.last = piece);
  }
  private literal(length: number): void {
    this.add(new Piece(this.text.slice(this.at, (this.at += length))));
  }

  private plain(): void {
    // After an address, the rest of the same text follows.
    if (this.at >= this.plainEnd) {
      PLAIN.lastIndex = this.at;
      PLAIN.test(this.text);
      this.plainEnd = PLAIN.lastIndex;
    }
    const end = this.plainEnd;
    for (let www = this.nextWww(this.at); www < end; www = this.nextWww(www + 1)) {
      if (!this.addresses.canBegin(www)) continue;
      const stop = this.addresses.endOf(www, this.brackets.length > 0);
      if (stop < 0) continue;
      if (www > this.at) this.literal(www - this.at);
      return this.bareLink(stop, "http://");
    }
    this.literal(end - this.at);
  }
  /** Kept until reading gets there, because looking through the whole rest again and again takes long. */
  private nextWww(from: number): number {
    if (this.www < from) {
      const found = this.context.linksAddresses ? this.text.indexOf("www.", from) : -1;
      this.www = found < 0 ? Infinity : found;
    }
    return this.www;
  }
  private bareLink(end: number, before: string): void {
    const address = this.text.slice(this.at, end);
    this.at = end;
    const node: MarkdownInline = { type: "link", href: before + address, children: [{ type: "text", text: address }] };
    this.bare.add(node);
    this.add(new Piece("", node, 1));
  }
  private colon(): void {
    const { text, at } = this;
    if (this.context.linksAddresses && text.startsWith("://", at)) {
      const scheme = SCHEME_BEFORE.exec(text.slice(Math.max(0, at - 5), at))?.[0];
      const start = at - (scheme?.length ?? 0);
      if (scheme && this.last && !this.last.node && this.last.text.endsWith(scheme) && this.addresses.canBegin(start)) {
        const end = this.addresses.endOf(at + 3, this.brackets.length > 0);
        if (end >= 0) {
          this.last.text = this.last.text.slice(0, -scheme.length);
          this.at = start;
          return this.bareLink(end, "");
        }
      }
    }
    this.literal(1);
  }

  private lineBreak(): void {
    this.at++;
    const { last } = this;
    const before = last && !last.node ? last.text : "";
    let end = before.length;
    while (before[end - 1] === " ") end--;
    if (last && end < before.length) last.text = before.slice(0, end);
    this.add(before.length - end >= 2 ? new Piece("", { type: "lineBreak" }) : new Piece("\n"));
    while (this.text[this.at] === " ") this.at++;
  }

  private escape(): void {
    const next = this.text[this.at + 1];
    if (next === "\n") {
      this.at += 2;
      this.add(new Piece("", { type: "lineBreak" }));
      while (this.text[this.at] === " ") this.at++;
    } else if (next !== undefined && isEscapable(next.charCodeAt(0))) {
      this.at++;
      this.literal(1);
    } else this.literal(1);
  }

  private entity(): void {
    ENTITY_HERE.lastIndex = this.at;
    const match = ENTITY_HERE.exec(this.text);
    const characters = match && decodeEntity(match[1], match[2], match[3], this.context.entities);
    if (!characters) return this.literal(1);
    this.at += match[0].length;
    this.add(new Piece(characters));
  }

  /** The place of the next backticks that are as many as these, or -1. */
  private nextTicks(length: number, from: number): number {
    if (!this.ticks) {
      this.ticks = new Map();
      for (const { 0: { length: count }, index } of this.text.matchAll(/`+/g)) {
        const places = this.ticks.get(count);
        if (places) places.push(index);
        else this.ticks.set(count, [index]);
      }
      // Taken from the end, so what lies behind is gone for good.
      for (const places of this.ticks.values()) places.reverse();
    }
    const places = this.ticks.get(length);
    while (places?.length && places[places.length - 1] < from) places.pop();
    return places?.length ? places[places.length - 1] : -1;
  }
  private code(): void {
    TICKS.lastIndex = this.at;
    TICKS.test(this.text);
    const start = TICKS.lastIndex;
    const length = start - this.at;
    let end = this.nextTicks(length, start);
    if (end < 0 && this.isGrowing) end = this.text.length;
    if (end < 0) return this.literal(length);
    let code = this.text.slice(start, end).replace(/\n/g, " ");
    if (code.length > 2 && code.startsWith(" ") && code.endsWith(" ") && /[^ ]/.test(code)) code = code.slice(1, -1);
    this.at = Math.min(end + length, this.text.length);
    if (code) this.add(new Piece("", { type: "codeSpan", text: code }));
  }

  private angle(): void {
    for (const [pattern, before] of [[AUTOLINK, ""], [EMAIL_LINK, "mailto:"]] as const) {
      pattern.lastIndex = this.at;
      const match = pattern.exec(this.text);
      if (!match) continue;
      this.at = pattern.lastIndex;
      const node: MarkdownInline = { type: "link", href: before + match[1], children: [{ type: "text", text: match[1] }] };
      this.bare.add(node);
      this.add(new Piece("", node, 1));
      return;
    }
    const end = this.html.endOf(this.at);
    if (end < 0) return this.literal(1);
    this.add(new Piece("", { type: "inlineHtml", text: this.text.slice(this.at, end) }));
    this.at = end;
  }

  private delimiter(sign: string): void {
    const { text } = this;
    const start = this.at;
    let end = start;
    while (text[end] === sign) end++;
    const length = end - start;
    const before = start === 0 ? "" : characterBefore(text, start);
    const after = end >= text.length ? "" : String.fromCodePoint(text.codePointAt(end)!);
    this.literal(length);
    // GitHub's rules have two for a line through the text. One is often a "about", as in ~5.
    if (sign === "~" && length !== 2) return;
    const [spaceBefore, spaceAfter] = [isWhitespace(before), isWhitespace(after)];
    const [signBefore, signAfter] = [!spaceBefore && isPunctuation(before), !spaceAfter && isPunctuation(after)];
    const isLeft = !spaceAfter && (!signAfter || spaceBefore || signBefore);
    const isRight = !spaceBefore && (!signBefore || spaceAfter || signAfter);
    const canOpen = sign === "_" ? isLeft && (!isRight || signBefore) : isLeft;
    const canClose = sign === "_" ? isRight && (!isLeft || signAfter) : isRight;
    if (!canOpen && !canClose) return;
    const entry: Delimiter = { sign, at: start, piece: this.last!, length, left: length, canOpen, canClose, isClear: !isRight || signBefore, previous: this.delimiters, next: null };
    if (this.delimiters) this.delimiters.next = entry;
    this.delimiters = entry;
  }

  private openBracket(isImage: boolean): void {
    const top = this.brackets[this.brackets.length - 1];
    if (top) top.hasBrackets = true;
    this.literal(isImage ? 2 : 1);
    this.brackets.push({ piece: this.last!, isImage, at: this.at, delimiter: this.delimiters, hasBrackets: false, bareLinks: this.bare.size });
  }

  private closeBracket(): void {
    const bracket = this.brackets.pop();
    const isClosed = bracket && !bracket.isImage && this.brackets.length < this.closedBelow;
    this.closedBelow = Math.min(this.closedBelow, this.brackets.length);
    const labelStop = this.at;
    if (!bracket || isClosed) return this.literal(1);
    this.at++;
    const target = this.linkTarget(bracket, labelStop);
    if (target) return this.wrapLink(bracket, target);
    if (this.isGrowing && this.isUnfinished(bracket)) return this.dropLink(bracket);
    this.at = labelStop;
    this.literal(1);
  }

  private linkTarget(bracket: Bracket, labelStop: number): Definition | null {
    const { text, at } = this;
    if (text[at] === "(") {
      const address = this.address(at + 1);
      if (address) return address;
    }
    const end = labelEnd(text, at);
    const isFull = end > at + 2;
    if (!isFull && bracket.hasBrackets) return null;
    const label = labelOf(isFull ? text.slice(at + 1, end - 1) : text.slice(bracket.at, labelStop));
    const definition = label ? this.context.define(label) : undefined;
    if (!definition) return null;
    if (end > at) this.at = end;
    return definition;
  }
  /** `(address "title")` */
  private address(start: number): Definition | null {
    const { text } = this;
    let at = skipSpace(text, start);
    const address = readDestination(text, at, this.context.entities);
    if (address) at = address.end;
    // "[a]()" has no address, and is a link all the same. "[a](<b" is not.
    else if (text[at] !== ")") return null;
    const beforeTitle = skipSpace(text, at);
    const title = beforeTitle > at ? this.titles.read(beforeTitle) : null;
    at = skipSpace(text, title ? title.end : beforeTitle);
    if (text[at] !== ")") return null;
    this.at = at + 1;
    return { href: address?.value ?? "", ...(title?.value && { title: title.value }) };
  }

  private wrapLink(bracket: Bracket, { href, title }: Definition): void {
    this.pairDelimiters(bracket.delimiter);
    const more = title === undefined ? {} : { title };
    if (bracket.isImage) {
      const { nodes } = this.takeAfter(bracket.piece);
      this.replace(bracket.piece, new Piece("", { type: "image", src: href, alt: textOf(nodes), ...more }));
      return;
    }
    const { nodes, depth } = this.takeAfter(bracket.piece);
    const children = this.bare.size > bracket.bareLinks ? this.withoutBareLinks(nodes) : nodes;
    this.replace(bracket.piece, this.wrapped({ type: "link", href, ...more, children }, depth));
    // Links have no links in them.
    this.closedBelow = this.brackets.length;
  }
  private withoutBareLinks(nodes: MarkdownInline[]): MarkdownInline[] {
    return joinTexts(nodes.flatMap((node) => (this.bare.has(node) && "children" in node ? node.children : "children" in node ? [{ ...node, children: this.withoutBareLinks(node.children) }] : [node])));
  }

  /** A node around others. When they are too deep already it is their text, and the marks around it are not looked at anymore. */
  private wrapped(node: MarkdownInline & { children: MarkdownInline[] }, depth: number): Piece {
    if (depth < this.context.maxDepth) return new Piece("", node, depth + 1);
    this.context.onTooDeep();
    this.isTooDeep = true;
    return new Piece(textOf(node.children));
  }
  /** Takes everything after a piece out of the line. */
  private takeAfter(piece: Piece, end: Piece | null = null): { nodes: MarkdownInline[]; depth: number } {
    const taken = this.finish(piece.next, end);
    piece.next = end;
    if (end) end.previous = piece;
    else this.last = piece;
    return taken;
  }
  private replace(old: Piece, piece: Piece): void {
    piece.previous = old.previous;
    piece.next = old.next;
    if (old.previous) old.previous.next = piece;
    else this.first = piece;
    if (old.next) old.next.previous = piece;
    else this.last = piece;
  }
  private remove({ previous, next }: Piece): void {
    if (previous) previous.next = next;
    else this.first = next;
    if (next) next.previous = previous;
    else this.last = previous;
  }

  private drop({ previous, next }: Delimiter): void {
    if (previous) previous.next = next;
    if (next) next.previous = previous;
    else this.delimiters = previous;
  }
  /** Finds what belongs together among the marks after `bottom`, and takes all of them off the list. */
  private pairDelimiters(bottom: Delimiter | null): void {
    // For each kind of mark, the place before which there is nothing that opens it.
    const lowest = new Map<string, number>();
    let closer = this.delimiters;
    if (closer === bottom) return;
    while (closer && closer.previous !== bottom) closer = closer.previous;
    while (closer && !this.isTooDeep) {
      if (!closer.canClose) {
        closer = closer.next;
        continue;
      }
      const kind = `${closer.sign}${closer.canOpen}${closer.length % 3}`;
      const stop = lowest.get(kind) ?? -1;
      let opener = closer.previous;
      while (opener && opener !== bottom && opener.at >= stop && !belongTogether(opener, closer)) opener = opener.previous;
      if (!opener || opener === bottom || opener.at < stop) {
        const next: Delimiter | null = closer.next;
        lowest.set(kind, closer.at);
        if (!closer.canOpen) this.drop(closer);
        closer = next;
        continue;
      }
      // Marks between the two belong to nothing.
      opener.next = closer;
      closer.previous = opener;
      const used = opener.left >= 2 && closer.left >= 2 ? 2 : 1;
      this.wrapMark(opener, closer.piece, used);
      this.useUp(closer, used);
      if (!closer.left) closer = closer.next;
    }
    // The rest stays text.
    if (!this.isGrowing || bottom) {
      this.delimiters = bottom;
      if (bottom) bottom.next = null;
    }
  }
  private wrapMark(opener: Delimiter, end: Piece | null, used: number): void {
    const { nodes, depth } = this.takeAfter(opener.piece, end);
    const mark = this.wrapped({ type: opener.sign === "~" ? "strike" : used === 2 ? "strong" : "emphasis", children: nodes }, depth);
    mark.previous = opener.piece;
    mark.next = end;
    opener.piece.next = mark;
    if (end) end.previous = mark;
    else this.last = mark;
    this.useUp(opener, used);
  }
  private useUp(delimiter: Delimiter, used: number): void {
    delimiter.left -= used;
    delimiter.piece.text = delimiter.piece.text.slice(used);
    if (delimiter.left) return;
    this.remove(delimiter.piece);
    this.drop(delimiter);
  }

  /** Joins texts that are next to each other, and finds email addresses in them. */
  private finish(from: Piece | null, end: Piece | null): { nodes: MarkdownInline[]; depth: number } {
    const nodes: MarkdownInline[] = [];
    let depth = 0;
    let texts: string[] = [];
    const flush = () => {
      const text = texts.join("");
      texts = [];
      if (!text) return;
      if (!this.context.linksAddresses || !text.includes("@")) nodes.push({ type: "text", text });
      else nodes.push(...linkEmails(text, (link) => this.bare.add(link)));
    };
    for (let piece = from; piece && piece !== end; piece = piece.next) {
      depth = Math.max(depth, piece.depth);
      if (piece.node) {
        flush();
        nodes.push(piece.node);
      } else texts.push(piece.text);
    }
    flush();
    return { nodes, depth };
  }

  // What follows is only for a text that is still arriving. See unfinished.ts.

  /** Nothing follows, or an address that has not ended, so this can still become a link. */
  private isUnfinished(bracket: Bracket): boolean {
    const rest = this.text.slice(this.at);
    if (!rest) return isWhitespace(this.text[bracket.at - 2] ?? "") && !NO_LINK.test(this.text.slice(bracket.at, -1));
    return rest.length < 3000 && /^\(\s*(?:<[^<>\n]*|[^\s<]\S*)?(?:\s+(?:"[^"]*|'[^']*|\([^()]*)?)?$/.test(rest);
  }
  /** Shows the text of a link that has no address yet, and nothing of a picture. */
  private dropLink(bracket: Bracket): void {
    this.at = this.text.length;
    if (bracket.isImage) this.takeAfter(bracket.piece);
    this.remove(bracket.piece);
  }
  /** The last one can still be closed, unless it is far away or belongs to a word, as in "list[0". */
  private closeBrackets(): void {
    const bracket = this.brackets.pop();
    if (!bracket || this.text.length - bracket.at > 300) return;
    if (!bracket.isImage && !isWhitespace(this.text[bracket.at - 2] ?? "")) return;
    // "[1" is rarely a link. It waits until the bracket is closed, and is then shown with both.
    if (bracket.isImage || NO_LINK.test(this.text.slice(bracket.at))) this.takeAfter(bracket.piece);
    this.dropLink(bracket);
  }
  private closeDelimiters(): void {
    for (let entry = this.delimiters; entry && !this.isTooDeep; entry = entry.previous) {
      if (!entry.canOpen || !entry.isClear || !entry.piece.next) continue;
      while (entry.left && !this.isTooDeep) this.wrapMark(entry, null, entry.left >= 2 ? 2 : 1);
    }
  }
}

const characterBefore = (text: string, at: number): string => {
  const code = text.charCodeAt(at - 1);
  return code >= 0xdc00 && code < 0xe000 && at > 1 ? text.slice(at - 2, at) : text[at - 1];
};
/** With the rule of three: `**a*b**` is not `*` and `*`. */
const belongTogether = (opener: Delimiter, closer: Delimiter): boolean => {
  if (opener.sign !== closer.sign || !opener.canOpen) return false;
  if (closer.sign === "~") return true;
  return !((closer.canOpen || opener.canClose) && closer.length % 3 !== 0 && (opener.length + closer.length) % 3 === 0);
};
const joinTexts = (nodes: MarkdownInline[]): MarkdownInline[] => {
  const joined: MarkdownInline[] = [];
  let texts: string[] = [];
  const flush = () => {
    if (texts.length) joined.push({ type: "text", text: texts.join("") });
    texts = [];
  };
  for (const node of nodes) {
    if (node.type === "text") texts.push(node.text);
    else {
      flush();
      joined.push(node);
    }
  }
  flush();
  return joined;
};

/** Reads the marks inside of a paragraph, a heading, or a cell. `isGrowing` closes what is still open at the end. */
export const parseInlines = (text: string, context: InlineContext, isGrowing = false): MarkdownInline[] =>
  new InlineParser(trimEnd(isGrowing ? withoutUnfinishedEnd(text) : text), context, isGrowing).parse();
