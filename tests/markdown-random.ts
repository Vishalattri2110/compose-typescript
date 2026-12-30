// @ts-expect-error it has no types
import { HtmlRenderer, Parser } from "commonmark";
import MarkdownIt, { type Token } from "markdown-it";
import { allEntities, parseMarkdown, type MarkdownBlock, type MarkdownInline, type MarkdownItem } from "../src/markdown/index.ts";
import { markdownHtml } from "./markdown-html.ts";
import { textOf } from "../src/markdown/text-of.ts";

/** The same numbers for the same seed, on every computer. */
export const randomFrom = (seed: number) => {
  let state = seed >>> 0;
  return (below: number): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) % below;
  };
};

const INLINE = ["a", "b", "foo", " ", " ", " ", "*", "*", "**", "**", "***", "_", "__", " ~~", "~~ ", "`", "``", "[", "[", "]", "]", "](u)", "](/a \"t\")", "](<b c>)", "![", "[foo]", "[foo][]", "[a][foo]", "\\", "\\*", "\\[", "&amp;", "&copy;", "&#65;", "&", "<b>", "</b>", "<i a='b'>", "<!-- c -->", "<ab:c>", "<", ">", "!", "(", ")", "\"", ".", "  \n", "\\\n", "\n", "|", "é", "“", "1"];
const LINES = ["a", "foo bar", "# a", "## b ##", "#", "- a", "- ", "* b", "+ c", "1. a", "2. b", "1) c", "10. d", "> a", "> ", ">", ">> b", "```", "``` ts x", "~~~", "    code", "\tcode", "  two", "   three", "---", "***", "===", "- - -", "|a|b|", "|-|-|", "a | b", "--|:-:", "|c|", "|:-|", "<div>", "</div>", "<b>x</b>", "<!-- x", "-->", "[foo]: /u", "[foo]: <x y> 't'", "[bar]:", "", "", "", "", "- [ ] t", "-\ta", "`a", "*a", "b*"];
const INDENTS = ["", "", "", "", " ", "  ", "   ", "    ", "\t", "> ", "- ", "  - ", "1. "];

/** Without spaces at the end: markdown-it leaves them out of code that is never closed. */
export const randomText = (random: (below: number) => number): string => anyText(random).trimEnd();
const anyText = (random: (below: number) => number): string => {
  const pick = (from: readonly string[]) => from[random(from.length)];
  const inline = () => Array.from({ length: 1 + random(9) }, () => pick(INLINE)).join("");
  if (random(3) === 0) return `${inline()}${inline()}${random(2) ? "\n\n[foo]: /url 'title'" : ""}`;
  return Array.from({ length: 1 + random(9) }, () => pick(INDENTS) + (random(4) ? pick(LINES) : inline())).join("\n");
};

const md = new MarkdownIt({ html: true, linkify: false, maxNesting: 1000 });
/**
 * Where a table begins, two things are ours on purpose, and as in cmark-gfm, which GitHub uses. A line that begins a quote, a list, or another
 * block does that, and is no head of a table. And "|a|" with "---" below it is a heading, because that line has no "|".
 */
const { ruler } = md.block;
type BlockRule = Parameters<typeof ruler.at>[1];
const table = (ruler as unknown as { __rules__: { name: string; fn: BlockRule }[] }).__rules__.find(({ name }) => name === "table")!.fn;
const lineOf = (state: Parameters<BlockRule>[0], line: number) => state.src.slice(state.bMarks[line] + state.tShift[line], state.eMarks[line]);
ruler.at("table", (state, start, end, silent) => {
  if (start + 1 < end && !lineOf(state, start + 1).includes("|")) return false;
  const beginsOther = ruler.getRules("paragraph").some((rule) => rule !== tableRule() && rule(state, start, end, true));
  return !beginsOther && !/^<\/?[a-z][^<>|]*>\s*$/i.test(lineOf(state, start)) && table(state, start, end, silent);
}, { alt: ["paragraph", "reference"] });
const tableRule = () => (ruler as unknown as { __rules__: { name: string; fn: BlockRule }[] }).__rules__.find(({ name }) => name === "table")!.fn;
md.validateLink = () => true;
md.normalizeLink = (address) => address;

const alignOf = (style: unknown) => ({ "text-align:left": "start", "text-align:center": "center", "text-align:right": "end" })[String(style)] as "start" ?? null;
const joined = (nodes: MarkdownInline[]): MarkdownInline[] => nodes.reduce<MarkdownInline[]>((all, node) => {
  const last = all[all.length - 1];
  if (node?.type === "text" && last?.type === "text") all[all.length - 1] = { type: "text", text: last.text + node.text };
  else if (node?.type !== "text" || node.text) all.push(node);
  return all;
}, []);

const inlinesOf = (tokens: Token[]): MarkdownInline[] => {
  const stack: { node: MarkdownInline | null; children: MarkdownInline[] }[] = [{ node: null, children: [] }];
  const add = (node: MarkdownInline) => void stack[stack.length - 1].children.push(node);
  const attribute = (token: Token, name: string) => String(token.attrGet(name) ?? "");
  const withTitle = (token: Token) => (token.attrGet("title") ? { title: attribute(token, "title") } : {});
  for (const token of tokens) {
    if (token.nesting === 1) {
      const node = token.type === "link_open" ? { type: "link", href: attribute(token, "href"), ...withTitle(token) } : { type: { em_open: "emphasis", strong_open: "strong", s_open: "strike" }[token.type] };
      stack.push({ node: node as MarkdownInline, children: [] });
    } else if (token.nesting === -1) {
      const { node, children } = stack.pop()!;
      add({ ...node!, children: joined(children) } as MarkdownInline);
    } else if (token.type === "text" || token.type === "text_special") add({ type: "text", text: token.content });
    else if (token.type === "softbreak") add({ type: "text", text: "\n" });
    else if (token.type === "hardbreak") add({ type: "lineBreak" });
    else if (token.type === "code_inline") add({ type: "codeSpan", text: token.content });
    else if (token.type === "html_inline") add({ type: "inlineHtml", text: token.content });
    else if (token.type === "image") add({ type: "image", src: attribute(token, "src"), alt: textOf(inlinesOf(token.children!)), ...withTitle(token) });
    else throw new Error(`Unknown token ${token.type}`);
  }
  return joined(stack[0].children);
};

type Block = MarkdownBlock | MarkdownItem;
/** markdown-it has no task lists. */
const withCheckbox = (children: MarkdownBlock[]): MarkdownItem => {
  const [first, ...others] = children;
  const text = first?.type === "paragraph" ? first.children[0] : undefined;
  const checkbox = text?.type === "text" ? /^\[([ xX])\]\s+/.exec(text.text) : null;
  if (first?.type !== "paragraph" || text?.type !== "text" || !checkbox || (first.children.length === 1 && checkbox[0].length === text.text.length)) return { type: "item", children };
  const rest = text.text.slice(checkbox[0].length);
  return { type: "item", isChecked: checkbox[1] !== " ", children: [{ type: "paragraph", children: [...(rest ? [{ type: "text" as const, text: rest }] : []), ...first.children.slice(1)] }, ...others] };
};
/** What markdown-it reads, as a tree of ours. Headings have no ids. */
const treeOfMarkdownIt = (text: string, hasTables = true): unknown[] => {
  if (hasTables) md.enable("table");
  else md.disable("table");
  const tokens = md.parse(text, {});
  let at = 0;
  const upTo = (end: string): Block[] => {
    const blocks: Block[] = [];
    while (at < tokens.length && tokens[at].type !== end) blocks.push(next());
    at++;
    return blocks;
  };
  const inline = (): MarkdownInline[] => {
    const children = inlinesOf(tokens[at + 1].children!);
    at += 3;
    return children;
  };
  const next = (): Block => {
    const token = tokens[at];
    switch (token.type) {
      case "paragraph_open": return { type: "paragraph", children: inline() };
      case "heading_open": return { type: "heading", level: Number(token.tag[1]) as 1, children: inline() } as MarkdownBlock;
      case "blockquote_open": at++; return { type: "quote", children: upTo("blockquote_close") as MarkdownBlock[] };
      case "bullet_list_open": case "ordered_list_open": {
        const start = Number(token.attrGet("start") ?? 1);
        const begin = at++;
        const items = upTo(token.type.replace("open", "close")) as MarkdownItem[];
        const isLoose = tokens.slice(begin, at).some((inside) => inside.type === "paragraph_open" && inside.level === token.level + 2 && !inside.hidden);
        return { type: "list", isOrdered: token.type === "ordered_list_open", ...(start !== 1 && { start }), isLoose, items };
      }
      case "list_item_open": at++; return withCheckbox(upTo("list_item_close") as MarkdownBlock[]);
      case "fence": case "code_block": {
        at++;
        const [, language, meta] = /^(\S*)\s*([^]*)$/.exec(md.utils.unescapeAll(token.info).trim())!;
        return { type: "code", text: token.content.replace(/\n$/, ""), ...(language && { language }), ...(meta && { meta }) };
      }
      case "html_block": at++; return { type: "html", text: token.content.replace(/\n$/, "") };
      case "hr": at++; return { type: "divider" };
      case "table_open": {
        const [align, rows]: [ReturnType<typeof alignOf>[], MarkdownInline[][][]] = [[], []];
        for (; tokens[at].type !== "table_close"; at++) {
          if (tokens[at].type === "tr_open") rows.push([]);
          if (tokens[at].type === "th_open") align.push(alignOf(tokens[at].attrGet("style")));
          if (tokens[at].type === "inline") rows[rows.length - 1].push(inlinesOf(tokens[at].children!));
        }
        at++;
        const [head, ...others] = rows;
        return { type: "table", align, head, rows: others };
      }
      default: throw new Error(`Unknown token ${token.type}`);
    }
  };
  return upTo("");
};

/** Why the two trees differ. "unexplained" is a mistake of ours until somebody shows that it is not. */
export type Difference = "none" | "as CommonMark" | "link in a link" | "head of a table" | "unexplained";
const json = (tree: unknown): string => JSON.stringify(tree, (name, value) => (name === "id" ? undefined : value));
const treeOf = (text: string, maxCells?: number) => parseMarkdown(text, { entities: allEntities, linksAddresses: false, maxCells });
const withoutSpaces = (html: string) => html.replace(/<p><\/p>/g, "").replace(/\s+/g, " ").replace(/> | </g, (part) => part.trim());

/** It writes HTML in the text of a picture into its `alt`, and one link into the other. */
const commonmarkHtml = (text: string): string => {
  const root = new Parser().parse(text);
  const walker = root.walker();
  const extra: any[] = [];
  let depth = 0;
  for (let event = walker.next(); event; event = walker.next()) {
    if (event.node.type === "link") {
      if (event.entering && depth) extra.push(event.node);
      depth += event.entering ? 1 : -1;
    }
  }
  for (const link of extra) {
    while (link.firstChild) link.insertBefore(link.firstChild);
    link.unlink();
  }
  return new HtmlRenderer().render(root).replace(/(?<= alt=")[^"]*/g, (alt: string) => alt.replace(/<[^>]*>/g, ""));
};

export const compare = (text: string): { difference: Difference; ours: string; theirs: string } => {
  const [document, theirs] = [treeOf(text), json(treeOfMarkdownIt(text))];
  const ours = json(document.children);
  const result = (difference: Difference) => ({ difference, ours, theirs });
  if (ours === theirs) return result("none");
  // [<ab:c>](u): a link has no links in it, so the address is its text. markdown-it and commonmark.js put one <a> into the other, which HTML does not allow.
  const flat = json(withoutInnerLinks(JSON.parse(theirs)));
  if (ours === flat) return result("link in a link");
  // Where it is about CommonMark alone, its own program decides. markdown-it differs in how lines go on that are far to the right, and in marks at the
  // edge of the text of a picture. When a difference stays without GitHub's marks, it is not about those.
  const plain = text.replace(/\[ \] (?=t)/g, "").replace(/(?<!~)~~(?!~)/g, "\\~\\~");
  const plainTree = treeOf(plain, 0);
  const isAboutCommonMark = json(plainTree.children) !== json(treeOfMarkdownIt(plain, false));
  if (isAboutCommonMark && withoutSpaces(commonmarkHtml(plain)) === withoutSpaces(markdownHtml(plainTree))) return result("as CommonMark");
  // The last line of a paragraph can be the head, also where it goes on with a list or quote, as in cmark-gfm. markdown-it wants it where a block could begin.
  const isInOther = /^(?:\t| {4}|\s*(?:>|[-*+]\s|\d+[.)]\s))/m.test(text);
  return result(isInOther && json(treeOf(text, 0).children) === json(treeOfMarkdownIt(text, false)) ? "head of a table" : "unexplained");
};
const withoutInnerLinks = (nodes: any, isInLink = false): any => {
  if (!Array.isArray(nodes)) return typeof nodes !== "object" || !nodes ? nodes : Object.fromEntries(Object.entries(nodes).map(([name, value]) => [name, withoutInnerLinks(value, isInLink || nodes.type === "link")]));
  return joined(nodes.flatMap((node) => (isInLink && node?.type === "link" ? withoutInnerLinks(node.children, true) : [withoutInnerLinks(node, isInLink)])));
};
