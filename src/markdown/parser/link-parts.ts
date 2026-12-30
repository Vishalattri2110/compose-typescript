import type { EntityLookup } from "../nodes.ts";
import { isEscapable, isSpaceOrTab, unescape } from "./characters.ts";

export interface Definition {
  href: string;
  title?: string;
}
interface Part {
  value: string;
  end: number;
}

/** Parentheses in an address without `<` and `>`. CommonMark asks for three at least, and everybody has a limit. */
const MAX_PARENTHESES = 32;
const MAX_LABEL = 999;

/** `<` to `>`, or up to a space, with parentheses in pairs. */
export const readDestination = (text: string, start: number, entities: EntityLookup): Part | null => {
  if (text[start] === "<") {
    for (let at = start + 1; at < text.length; at++) {
      const character = text[at];
      if (character === ">") return { value: unescape(text.slice(start + 1, at), entities), end: at + 1 };
      if (character === "<" || character === "\n") return null;
      if (character === "\\" && isEscapable(text.charCodeAt(at + 1))) at++;
    }
    return null;
  }
  let open = 0;
  let at = start;
  for (; at < text.length; at++) {
    const code = text.charCodeAt(at);
    if (code <= 32 || code === 127) break;
    if (code === 92 && isEscapable(text.charCodeAt(at + 1))) at++;
    else if (code === 40 && ++open > MAX_PARENTHESES) return null;
    else if (code === 41 && --open < 0) break;
  }
  if (at === start || open > 0) return null;
  return { value: unescape(text.slice(start, at), entities), end: at };
};

/** Titles of one text. What was not closed once is not looked for again. */
export class TitleReader {
  private readonly missing = new Set<string>();
  constructor(private readonly text: string, private readonly entities: EntityLookup) {}

  read(start: number): Part | null {
    const { text } = this;
    const open = text[start];
    if (open !== '"' && open !== "'" && open !== "(") return null;
    if (this.missing.has(open)) return null;
    const close = open === "(" ? ")" : open;
    for (let at = start + 1; at < text.length; at++) {
      const character = text[at];
      if (character === close) return { value: unescape(text.slice(start + 1, at), this.entities), end: at + 1 };
      if (character === "(" && open === "(") return null;
      if (character === "\\") at++;
    }
    this.missing.add(open);
    return null;
  }
}

/** The end of `[label]`, or -1. */
export const labelEnd = (text: string, start: number): number => {
  if (text[start] !== "[") return -1;
  const last = Math.min(text.length, start + MAX_LABEL + 2);
  for (let at = start + 1; at < last; at++) {
    const character = text[at];
    if (character === "]") return at + 1;
    if (character === "[") return -1;
    if (character === "\\") at++;
  }
  return -1;
};
/** Two labels that differ in case or in the amount of space are the same. "" is none. */
export const labelOf = (text: string): string => (text.length > MAX_LABEL ? "" : text.trim().replace(/[ \t\r\n]+/g, " ").toLowerCase().toUpperCase());

/** Spaces with one line break at most. */
export const skipSpace = (text: string, start: number): number => {
  let at = start;
  while (isSpaceOrTab(text.charCodeAt(at))) at++;
  if (text[at] !== "\n") return at;
  at++;
  while (isSpaceOrTab(text.charCodeAt(at))) at++;
  return at;
};
/** The start of the next line when nothing else is on this one, or -1. */
const lineEnd = (text: string, start: number): number => {
  let at = start;
  while (isSpaceOrTab(text.charCodeAt(at))) at++;
  return at >= text.length ? text.length : text[at] === "\n" ? at + 1 : -1;
};

/** Reads `[label]: address "title"` at the beginning of a paragraph as often as it is there. Returns where the rest of the paragraph begins. */
export const readDefinitions = (text: string, entities: EntityLookup, found: (label: string, definition: Definition) => void): number => {
  if (text[0] !== "[") return 0;
  const titles = new TitleReader(text, entities);
  let start = 0;
  for (;;) {
    const afterLabel = labelEnd(text, start);
    const label = afterLabel > 0 && text[afterLabel] === ":" ? labelOf(text.slice(start + 1, afterLabel - 1)) : "";
    if (!label) return start;
    const address = readDestination(text, skipSpace(text, afterLabel + 1), entities);
    if (!address) return start;
    const beforeTitle = skipSpace(text, address.end);
    const title = beforeTitle > address.end ? titles.read(beforeTitle) : null;
    let end = title ? lineEnd(text, title.end) : -1;
    const hasTitle = end >= 0;
    // What looked like a title may be the beginning of the text.
    if (!hasTitle) end = lineEnd(text, address.end);
    if (end < 0) return start;
    found(label, { href: address.value, ...(hasTitle && title!.value && { title: title!.value }) });
    start = end;
  }
};
