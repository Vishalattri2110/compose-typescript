import type { MarkdownInline } from "../nodes.ts";

/** Addresses without `<` and `>`, as GitHub finds them: https://github.github.com/gfm/#autolinks-extension- */
const DOMAIN = /[\p{L}\p{N}\p{M}_.-]*/uy;
const BEFORE = /[\s*_~(]/;
const PUNCTUATION_AT_END = new Set("?!.,:*_~'\"");

interface Domain {
  start: number;
  end: number;
  lastDot: number;
  dotBefore: number;
  lastUnderscore: number;
}

/** The addresses in one text. */
export class AddressFinder {
  /** The last domain that was looked at. Another address can begin inside of it, and then its end is known already. */
  private known: Domain | undefined;
  constructor(private readonly text: string) {}

  /** Whether an address may begin here: at the start, or after a space or one of `*`, `_`, `~`, `(`. */
  canBegin(at: number): boolean {
    return at === 0 || BEFORE.test(this.text[at - 1]);
  }

  /** The end of the address whose domain begins at `domainStart`, or -1. Inside of `[`, a `]` ends it. */
  endOf(domainStart: number, isInBrackets: boolean): number {
    const { text } = this;
    const domain = this.domainAt(domainStart);
    // One dot at least, and no underscore in the last two parts.
    if (domain.lastDot < domainStart || domain.lastUnderscore > Math.max(domain.dotBefore, domainStart - 1)) return -1;
    let end = domain.end;
    while (end < text.length && !/[\s<]/.test(text[end]) && !(isInBrackets && text[end] === "]")) end++;
    return this.withoutEnding(domainStart, end);
  }

  private domainAt(start: number): Domain {
    if (this.known && start >= this.known.start && start < this.known.end) return this.known;
    DOMAIN.lastIndex = start;
    DOMAIN.test(this.text);
    let end = Math.max(DOMAIN.lastIndex, start);
    // The dot of a sentence.
    const whole = end;
    while (end > start && this.text[end - 1] === ".") end--;
    const domain = this.text.slice(start, end);
    const lastDot = domain.lastIndexOf(".");
    const dotBefore = lastDot > 0 ? domain.lastIndexOf(".", lastDot - 1) : -1;
    const place = (index: number) => (index < 0 ? -1 : start + index);
    return (this.known = { start, end: whole, lastDot: place(lastDot), dotBefore: place(dotBefore), lastUnderscore: place(domain.lastIndexOf("_")) });
  }

  /** Punctuation at the end belongs to the sentence, and so does a `)` that was opened before the address. */
  private withoutEnding(start: number, stop: number): number {
    const { text } = this;
    let end = stop;
    let extra = 0;
    for (let at = start; at < end; at++) extra += text[at] === ")" ? 1 : text[at] === "(" ? -1 : 0;
    while (end > start) {
      const last = text[end - 1];
      if (last === ")") {
        if (extra-- <= 0) break;
        end--;
      } else if (last === ";") {
        let at = end - 2;
        while (at > start && /[\da-zA-Z]/.test(text[at])) at--;
        end = at < end - 2 && text[at] === "&" ? at : end - 1;
      } else if (PUNCTUATION_AT_END.has(last)) end--;
      else break;
    }
    return end;
  }
}

const inName = (character: string | undefined): boolean => character !== undefined && /[\w.+-]/.test(character);
const inHost = (character: string | undefined): boolean => character !== undefined && /[\w.-]/.test(character);

/** Turns `name@example.com` in a text into a link. `made` gets each of them. */
export const linkEmails = (text: string, made: (link: MarkdownInline) => void): MarkdownInline[] => {
  const parts: MarkdownInline[] = [];
  let done = 0;
  for (let sign = text.indexOf("@"); sign >= 0; sign = text.indexOf("@", sign + 1)) {
    let start = sign;
    while (start > done && inName(text[start - 1])) start--;
    if (start === sign) continue;
    let end = sign + 1;
    while (inHost(text[end])) end++;
    // "me@example.com." ends a sentence. "me@example.com_" and "me@example.com-" are no addresses.
    while (text[end - 1] === ".") end--;
    const host = text.slice(sign + 1, end);
    if (!host.includes(".") || host.startsWith(".") || /[_-]$/.test(host) || text[end] === "@") continue;
    if (start > done) parts.push({ type: "text", text: text.slice(done, start) });
    const address = text.slice(start, end);
    const link: MarkdownInline = { type: "link", href: `mailto:${address}`, children: [{ type: "text", text: address }] };
    made(link);
    parts.push(link);
    done = end;
    sign = end - 1;
  }
  if (done < text.length) parts.push({ type: "text", text: text.slice(done) });
  return parts;
};
