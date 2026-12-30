const NAME = /[a-zA-Z][a-zA-Z\d-]*/y;
const ATTRIBUTE_NAME = /[a-zA-Z_:][\w.:-]*/y;
const UNQUOTED = /[^\s"'=<>`]+/y;
const SPACE = /[ \t\n\r\f\v]*/y;

const endOf = (pattern: RegExp, text: string, at: number): number => {
  pattern.lastIndex = at;
  return pattern.test(text) ? pattern.lastIndex : -1;
};

/**
 * Finds HTML in one text. Nothing is looked for twice: once there is no `-->` after some place, there is none after a later one, and an attribute
 * that led to no `>` does not lead to one when another tag gets there.
 */
export class HtmlScanner {
  private readonly missing = new Set<string>();
  private readonly deadEnds = new Set<number>();

  constructor(private readonly text: string) {}

  /** Where the HTML that begins at `at` ends, or -1. */
  endOf(at: number): number {
    const { text } = this;
    const next = text[at + 1];
    if (next === "?") return this.after("?>", at + 2);
    if (next !== "!") return this.tagEnd(at);
    if (text.startsWith("<!--", at)) {
      if (text.startsWith("<!-->", at)) return at + 5;
      if (text.startsWith("<!--->", at)) return at + 6;
      return this.after("-->", at + 4);
    }
    if (text.startsWith("<![CDATA[", at)) return this.after("]]>", at + 9);
    return /[a-zA-Z]/.test(text[at + 2] ?? "") ? this.after(">", at + 2) : -1;
  }

  /** An opening or a closing tag. */
  tagEnd(start: number): number {
    const { text } = this;
    const isClosing = text[start + 1] === "/";
    let at = endOf(NAME, text, start + (isClosing ? 2 : 1));
    if (at < 0) return -1;
    if (isClosing) {
      at = endOf(SPACE, text, at);
      return text[at] === ">" ? at + 1 : -1;
    }
    const passed: number[] = [];
    for (;;) {
      if (this.deadEnds.has(at)) break;
      passed.push(at);
      const afterSpace = endOf(SPACE, text, at);
      if (text[afterSpace] === ">") return afterSpace + 1;
      if (text[afterSpace] === "/") {
        if (text[afterSpace + 1] === ">") return afterSpace + 2;
        break;
      }
      const afterName = afterSpace > at ? endOf(ATTRIBUTE_NAME, text, afterSpace) : -1;
      if (afterName < 0) break;
      const equals = endOf(SPACE, text, afterName);
      if (text[equals] !== "=") {
        at = afterName;
        continue;
      }
      const value = endOf(SPACE, text, equals + 1);
      const quote = text[value];
      at = quote === '"' || quote === "'" ? this.after(quote, value + 1) : endOf(UNQUOTED, text, value);
      if (at < 0) break;
    }
    for (const place of passed) this.deadEnds.add(place);
    return -1;
  }

  private after(ending: string, from: number): number {
    if (this.missing.has(ending)) return -1;
    const found = this.text.indexOf(ending, from);
    if (found < 0) this.missing.add(ending);
    return found < 0 ? -1 : found + ending.length;
  }
}

const BLOCK_TAGS = new Set(("address article aside base basefont blockquote body caption center col colgroup dd details dialog dir div dl dt fieldset figcaption figure footer form " +
  "frame frameset h1 h2 h3 h4 h5 h6 head header hr html iframe legend li link main menu menuitem nav noframes ol optgroup option p param search section summary table tbody td tfoot th " +
  "thead title tr track ul").split(" "));
/** How a block of HTML begins and ends. The two kinds that are not here end with an empty line. */
const PAIRS: [begin: RegExp, end: RegExp][] = [
  [/^<(?:script|pre|textarea|style)(?:[\s>]|$)/i, /<\/(?:script|pre|textarea|style)>/i],
  [/^<!--/, /-->/], [/^<\?/, /\?>/], [/^<!\[CDATA\[/, /\]\]>/], [/^<![a-zA-Z]/, />/],
];

/** What ends the block of HTML that begins with this line, null for an empty line, or undefined when it begins none. */
export const htmlBlockEnd = (line: string, canBeAnyTag: boolean): RegExp | null | undefined => {
  const pair = PAIRS.find(([begin]) => begin.test(line));
  if (pair) return pair[1];
  const tag = /^<\/?([a-zA-Z][a-zA-Z\d]*)(?:\s|\/?>|$)/.exec(line);
  if (tag && BLOCK_TAGS.has(tag[1].toLowerCase())) return null;
  if (!canBeAnyTag) return undefined;
  const end = new HtmlScanner(line).tagEnd(0);
  return end > 0 && !line.slice(end).trim() ? null : undefined;
};
