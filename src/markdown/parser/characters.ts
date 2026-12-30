import type { EntityLookup } from "../nodes.ts";

export const isSpaceOrTab = (code: number): boolean => code === 32 || code === 9;
const PUNCTUATION = /[\p{P}\p{S}]/u;
const WHITESPACE = /[\t\n\f\r\p{Zs}]/u;
export const isPunctuation = (character: string): boolean => PUNCTUATION.test(character);
/** The beginning and the end of a text count as whitespace. */
export const isWhitespace = (character: string): boolean => character === "" || WHITESPACE.test(character);

/** ASCII punctuation, which a backslash turns into itself. */
export const isEscapable = (code: number): boolean => (code > 32 && code < 48) || (code > 57 && code < 65) || (code > 90 && code < 97) || (code > 122 && code < 127);

/** Without spaces and tabs at the end. A regular expression for this needs a time that grows with the square of the spaces. */
export const trimEnd = (text: string): string => {
  let end = text.length;
  while (end && isSpaceOrTab(text.charCodeAt(end - 1))) end--;
  return text.slice(0, end);
};

/** The same at both ends. `trim()` also takes other kinds of spaces away, which are text in Markdown. */
export const trimSpaces = (text: string): string => {
  let start = 0;
  while (isSpaceOrTab(text.charCodeAt(start))) start++;
  return trimEnd(text.slice(start));
};
export const isBlank = (text: string): boolean => !/[^ \t]/.test(text);

const ENTITY = "&(?:#[xX]([\\da-fA-F]{1,6})|#(\\d{1,7})|([a-zA-Z][\\da-zA-Z]{1,31}));";
export const ENTITY_HERE = new RegExp(ENTITY, "y");
const ESCAPE_OR_ENTITY = new RegExp(`\\\\([!-/:-@[-\`{-~])|${ENTITY}`, "g");

export const decodeEntity = (hex: string | undefined, decimal: string | undefined, name: string | undefined, entities: EntityLookup): string | undefined => {
  if (name !== undefined) return entities(name);
  const code = hex !== undefined ? parseInt(hex, 16) : Number(decimal);
  return code === 0 || code > 0x10ffff || (code >= 0xd800 && code < 0xe000) ? "\ufffd" : String.fromCodePoint(code);
};
/** For addresses, titles, and the words after three backticks, where only escapes and entities mean something. */
export const unescape = (text: string, entities: EntityLookup): string =>
  /[\\&]/.test(text)
    ? text.replace(ESCAPE_OR_ENTITY, (all, escaped, hex, decimal, name) => escaped ?? decodeEntity(hex, decimal, name, entities) ?? all)
    : text;
