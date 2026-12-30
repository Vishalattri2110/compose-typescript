import type { CardElement } from "../element-tree.ts";
import type { Font } from "../font/font.ts";
import type { Pixels } from "../picture/pixels.ts";
import type { Style } from "../style/cascade.ts";

export interface Sides { top: number; right: number; bottom: number; left: number }

/** A row of glyphs that share a font and a style, at its place in the line. */
export interface GlyphRun { font: Font; style: Style; glyphs: { id: number; x: number }[]; x: number; width: number; element: CardElement }
/** What an inline element covers in one line, for its background and its border. */
export interface InlineArea { box: InlineBox; x: number; width: number; isFirst: boolean; isLast: boolean }
export interface Line { top: number; height: number; baseline: number; runs: GlyphRun[]; areas: InlineArea[]; atoms: Box[] }

export interface InlineBox { element: CardElement; style: Style }
export type InlineItem =
  | { kind: "text"; text: string; style: Style; element: CardElement }
  | { kind: "open" | "close"; box: InlineBox }
  | { kind: "atom"; box: Box }
  | { kind: "break" };

export interface Box {
  element: CardElement;
  style: Style;
  kind: "block" | "flex" | "grid" | "inline" | "picture" | "drawing";
  children: Box[];
  /** Taken out of the flow. */
  absolutes: Box[];
  items: InlineItem[];
  lines: Line[];
  picture: Pixels | null;
  /** The outer edge, seen from the outer edge of the box around it. */
  x: number;
  y: number;
  width: number;
  height: number;
  padding: Sides;
  border: Sides;
  /** Made for text or a part of an element, so it has no background of its own. */
  isAnonymous: boolean;
}

const SIDES = ["top", "right", "bottom", "left"] as const;
/** Percentages are always of the width, also above and below. */
export const sidesOf = (style: Style, name: "padding" | "margin", base: number): Sides =>
  Object.fromEntries(SIDES.map((side) => [side, style.length(`${name}-${side}`, base) ?? 0])) as unknown as Sides;
export const borderOf = (style: Style): Sides => Object.fromEntries(SIDES.map((side) => [side, Math.floor(style.length(`border-${side}-width`) ?? 0) || (style.length(`border-${side}-width`) ? 1 : 0)])) as unknown as Sides;
export const across = ({ left, right }: Sides): number => left + right;
export const down = ({ top, bottom }: Sides): number => top + bottom;
export const isAuto = (style: Style, side: keyof Sides): boolean => style.get(`margin-${side}`) === "auto";
