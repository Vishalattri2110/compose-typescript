import { isBranch, isCodeText, markTree, type MarkPart } from "./mark-tree.ts";
import type { EditorInline } from "./nodes.ts";

/** What a line is made of before it is written. `text` still has to be escaped, and `raw` is finished. */
type Token =
  | { type: "text"; text: string }
  | { type: "raw"; source: string }
  | { type: "open" | "close"; sign: string }
  | { type: "break" };

const SIGNS: Record<string, string> = { bold: "**", italic: "*", strike: "~~" };
/** What looks like the name of a character, such as `&copy;`. */
const ENTITY = /&(?=#?\w+;)/g;

const escaped = (text: string): string => {
  const plain = text.replace(/[\\`*_~[\]<>|]/g, "\\$&").replace(ENTITY, "\\&");
  // An address without a link would become one, and would swallow the signs after it.
  return plain.replace(/(https?|ftp|mailto|xmpp):/gi, "$1\\:").replace(/(www)\./gi, "$1\\.").replace(/@(?=[\w-])/g, "\\@");
};
const longestRun = (text: string, sign: string): number => {
  let [longest, run] = [0, 0];
  for (const letter of text) longest = Math.max(longest, run = letter === sign ? run + 1 : 0);
  return longest;
};
export const fenceFor = (text: string, least: number): string => "`".repeat(Math.max(least, longestRun(text, "`") + 1));
const codeSpan = (text: string): string => {
  const fence = fenceFor(text, 1);
  return /^`|`$/.test(text) || (/^ [^]* $/.test(text) && text.trim()) ? `${fence} ${text} ${fence}` : fence + text + fence;
};
export const addressOf = (href: string): string => {
  const address = href.trim().replace(/\s/g, encodeURIComponent).replace(ENTITY, "\\&");
  return /[()<>]|\\(?!&)/.test(address) || !address ? `<${address.replace(/[<>]|\\(?!&)/g, "\\$&")}>` : address;
};
const titleOf = (title?: string): string => (title ? ` "${title.replace(/\s+/g, " ").replace(/["\\]/g, "\\$&").replace(ENTITY, "\\&")}"` : "");

const tokensOf = (parts: readonly MarkPart[]): Token[] => parts.flatMap((part): Token[] => {
  if (!isBranch(part)) {
    if (part.type === "lineBreak") return [{ type: "break" }];
    return [isCodeText(part) ? { type: "raw", source: codeSpan(part.text) } : { type: "text", text: part.text }];
  }
  const { mark, children } = part;
  if (mark.type === "link") return [{ type: "raw", source: "[" }, ...tokensOf(children), { type: "raw", source: `](${addressOf(mark.href)}${titleOf(mark.title)})` }];
  const sign = SIGNS[mark.type];
  const inside = tokensOf(children);
  return sign ? [{ type: "open", sign }, ...inside, { type: "close", sign }] : inside;
});

/** A sign counts only when it touches a letter, so spaces and new lines go to the outside, and a sign around nothing goes away. */
const settled = (given: Token[]): Token[] => {
  const tokens = given.filter((token) => token.type !== "text" || token.text);
  for (let i = 0; i < tokens.length - 1; i++) {
    const [a, b] = [tokens[i], tokens[i + 1]];
    let put: Token[] | undefined;
    if (a.type === "open" && b.type === "close") put = [];
    else if (a.type === "open" && b.type === "break") put = [b, a];
    else if (a.type === "break" && b.type === "close") put = [b, a];
    else if (a.type === "open" && b.type === "text" && /^\s/.test(b.text)) {
      const text = b.text.trimStart();
      put = [{ ...b, text: b.text.slice(0, b.text.length - text.length) }, a, ...(text ? [{ ...b, text }] : [])];
    } else if (a.type === "text" && b.type === "close" && /\s$/.test(a.text)) {
      const text = a.text.trimEnd();
      put = [...(text ? [{ ...a, text }] : []), b, { ...a, text: a.text.slice(text.length) }];
    }
    if (!put) continue;
    tokens.splice(i, 2, ...put);
    i = Math.max(-1, i - 3);
  }
  return tokens;
};

const isBlankAtEnd = (token: Token | undefined): boolean => token?.type === "break" || (token?.type === "text" && !token.text.trim());
/** `**a***b*` cannot be read, so the sign for italic is another one where it touches a sign for bold. */
const apart = (tokens: Token[]): Token[] => {
  const isBold = (token: Token | undefined) => (token?.type === "open" || token?.type === "close") && token.sign === "**";
  const open: number[] = [];
  tokens.forEach((token, i) => {
    if (!("sign" in token) || token.sign !== "*") return;
    if (token.type === "open") return void open.push(i);
    const start = open.pop()!;
    if ([start - 1, start + 1, i - 1, i + 1].some((at) => isBold(tokens[at]))) for (const at of [start, i]) tokens[at] = { ...tokens[at], sign: "_" } as Token;
  });
  return tokens;
};

const isLetter = (letter: string | undefined): boolean => letter !== undefined && !/[\s\p{P}\p{S}]/u.test(letter);
const isPunctuation = (letter: string | undefined): boolean => letter !== undefined && /[\p{P}\p{S}]/u.test(letter);
const numberOf = (letter: string): string => `&#${letter.codePointAt(0)};`;
/** The first or last character next to a sign. */
const edge = (token: Token | undefined, side: "first" | "last"): string | undefined => {
  if (!token || token.type === "break") return undefined;
  const letters = token.type === "text" ? token.text : token.type === "raw" ? token.source : token.sign;
  return side === "first" ? [...letters.slice(0, 2)][0] : [...letters.slice(-2)].at(-1);
};
/** Whether a sign would not count next to a letter. */
const needsSign = (sign: Token | undefined, inside: string | undefined): boolean => sign !== undefined && "sign" in sign && (sign.sign === "_" || isPunctuation(inside));

/**
 * Text and marks as Markdown. A sign that has punctuation on its inner side and a letter on its outer side would stay a sign, as in `a**(b)**c`. That
 * letter is then written as a number, which every reader shows as the letter. Underlining is not there, because Markdown has no sign for it.
 *
 * `newLine` is what stands for a new line in a paragraph.
 */
export const markdownLine = (nodes: readonly EditorInline[], newLine: string): string => {
  const tokens = settled(tokensOf(markTree(nodes)));
  while (isBlankAtEnd(tokens.at(-1))) tokens.pop();
  while (isBlankAtEnd(tokens[0])) tokens.shift();
  apart(tokens);
  let out = "";
  for (const [i, token] of tokens.entries()) {
    if (token.type === "break") out += newLine;
    else if (token.type !== "text") out += token.type === "raw" ? token.source : token.sign;
    else {
      let { text } = token;
      let end = "";
      const [before, after] = [tokens[i - 1], tokens[i + 1]];
      const first = edge(token, "first")!;
      if (before?.type === "close" && isLetter(first) && needsSign(before, [...out.slice(-before.sign.length - 2, -before.sign.length)].at(-1))) {
        out += numberOf(first);
        text = text.slice(first.length);
      }
      const last = text ? edge({ ...token, text }, "last")! : "";
      const inside = tokens[i + 2];
      // A single letter may be written as a number itself, and then begins with a sign.
      const isAlone = inside?.type === "text" && [...inside.text].length === 1 && tokens[i + 3]?.type === "open";
      if (after?.type === "open" && isLetter(last || undefined) && (isAlone || needsSign(after, edge(inside, "first")))) {
        end = numberOf(last);
        text = text.slice(0, -last.length);
      }
      // "!" in front of a link would make a picture of it.
      const next = tokens.slice(i + 1).find((other) => !("sign" in other));
      if (last === "!" && next?.type === "raw" && next.source === "[") [text, end] = [text.slice(0, -1), "\\!"];
      out += escaped(text) + end;
    }
  }
  return out.replace(/^\s+|\s+$/g, "");
};
