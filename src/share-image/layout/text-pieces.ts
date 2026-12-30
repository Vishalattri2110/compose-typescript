import { CannotDraw } from "../cannot-draw.ts";
import { nameOf, type CardElement } from "../element-tree.ts";
import type { Font } from "../font/font.ts";
import type { Style } from "../style/cascade.ts";
import type { Fonts } from "../text/fonts.ts";
import { mayBreak, readableText } from "../text/letters.ts";
import type { Box, InlineBox, InlineItem } from "./box.ts";

/** The smallest thing that can be moved to the next line together with others: one letter, an edge of an element, or a box. */
export type Piece =
  | { kind: "letter"; id: number; font: Font; style: Style; element: CardElement; letter: string; width: number; isSpace: boolean; breaksAfter: boolean }
  | { kind: "edge"; box: InlineBox; isOpen: boolean; width: number }
  | { kind: "atom"; box: Box; width: number }
  | { kind: "break" };

const transformed = (text: string, how: string, element: CardElement): string => {
  if (how === "uppercase") return text.toLocaleUpperCase(element.language || undefined);
  if (how === "lowercase") return text.toLocaleLowerCase(element.language || undefined);
  if (how === "capitalize") return text.replace(/(^|[^\p{L}\p{N}'’])(\p{L})/gu, (_, before: string, letter: string) => before + letter.toLocaleUpperCase(element.language || undefined));
  if (how !== "none") throw new CannotDraw(`text-transform: ${how} cannot be drawn.`);
  return text;
};

const DIGITS = [48, 49, 50, 51, 52, 53, 54, 55, 56, 57];
/** Digits below each other need the same width. Most fonts have them like that anyway, and the others are not known here. */
const checkDigits = (font: Font, how: string, what: () => string): void => {
  const isFine = how === "normal" || (/^(tabular-nums|lining-nums|\s)+$/.test(how) && new Set(DIGITS.map((code) => font.widthOf(font.glyphOf(code)))).size === 1);
  if (!isFine) throw new CannotDraw(`font-variant-numeric: ${how} cannot be drawn with this font (on ${what()}).`);
};

const edgeOf = ({ style }: InlineBox, side: "left" | "right"): number =>
  (style.length(`margin-${side}`, 0) ?? 0) + (style.length(`border-${side}-width`) ?? 0) + (style.length(`padding-${side}`, 0) ?? 0);

/** Text as letters of fonts, with their widths, and with every space that is not shown taken out. */
export const piecesOf = (items: InlineItem[], fonts: Fonts, widthOfAtom: (box: Box) => number): Piece[] => {
  const pieces: Piece[] = [];
  /** Spaces at the start, and behind another space, are not there. */
  let wasSpace = true;
  for (const item of items) {
    if (item.kind === "break") {
      pieces.push({ kind: "break" });
      wasSpace = true;
    } else if (item.kind === "atom") {
      pieces.push({ kind: "atom", box: item.box, width: widthOfAtom(item.box) });
      wasSpace = false;
    } else if (item.kind !== "text") {
      pieces.push({ kind: "edge", box: item.box, isOpen: item.kind === "open", width: edgeOf(item.box, item.kind === "open" ? "left" : "right") });
    } else {
      const { style, element } = item;
      const what = () => nameOf(element);
      const space = style.get("white-space");
      const keepsLines = /^(pre|pre-wrap|pre-line|break-spaces)$/.test(space);
      const keepsSpaces = /^(pre|pre-wrap|break-spaces)$/.test(space);
      const [between, more] = [style.length("letter-spacing") ?? 0, style.length("word-spacing") ?? 0];
      const letters = [...readableText(transformed(item.text, style.get("text-transform"), element), what)];
      let last: Extract<Piece, { kind: "letter" }> | null = null;
      for (const [i, given] of letters.entries()) {
        const isLine = /[\n\r\u2028]/.test(given);
        if (isLine && keepsLines) {
          pieces.push({ kind: "break" });
          wasSpace = true;
          last = null;
          continue;
        }
        const isSpace = /[ \t\n\r\f]/.test(given);
        if (isSpace && wasSpace && !keepsSpaces) continue;
        wasSpace = isSpace;
        const letter = isSpace ? " " : given;
        const next = letters[i + 1];
        const isHidden = letter === "\u200b" || letter === "\u00ad" || letter === "\u2060";
        // A space that stays on one line is as good as a letter.
        const wraps = !/^(nowrap|pre)$/.test(space);
        const breaksAfter = wraps && (isSpace || (next !== undefined && !/\s/.test(next) && mayBreak(letter, next)));
        const code = letter === "\u2011" ? 0x2010 : letter === "\u00a0" ? 32 : letter.codePointAt(0)!;
        const font = isHidden ? fonts.mainFont(style, what) : fonts.fontFor(code, style, what);
        const id = isHidden ? -1 : font.glyphOf(code);
        if (code >= 48 && code <= 57) checkDigits(font, style.get("font-variant-numeric"), what);
        const scale = style.fontSize / font.unitsPerEm;
        if (last && last.font === font && last.id >= 0 && id >= 0) last.width += font.kerning(last.id, id) * scale;
        const width: number = isHidden ? 0 : font.widthOf(id) * scale + between + (isSpace ? more : 0);
        last = { kind: "letter", id, font, style, element, letter, width, isSpace, breaksAfter };
        pieces.push(last);
      }
    }
  }
  return pieces;
};
