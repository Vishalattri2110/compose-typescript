import { CannotDraw } from "../cannot-draw.ts";
import { nameOf } from "../element-tree.ts";
import type { Font } from "../font/font.ts";
import type { Style } from "../style/cascade.ts";
import type { Fonts } from "../text/fonts.ts";
import type { Box, GlyphRun, InlineArea, InlineBox, Line } from "./box.ts";
import type { Piece } from "./text-pieces.ts";

const widthOf = (piece: Piece): number => (piece.kind === "break" ? 0 : piece.width);
const isSpace = (piece: Piece): boolean => piece.kind === "letter" && piece.isSpace;
const breaksAfter = (piece: Piece, next: Piece | undefined): boolean =>
  piece.kind === "letter" ? piece.breaksAfter : piece.kind === "atom" ? Boolean(next) : piece.kind === "break";

/** What has to stay together on one line. */
const groupsOf = (pieces: Piece[]): Piece[][] => {
  const groups: Piece[][] = [];
  let group: Piece[] = [];
  pieces.forEach((piece, i) => {
    const next = pieces[i + 1];
    // An element that ends or begins here goes with the letter it belongs to.
    if (piece.kind === "atom" && group.some((one) => one.kind !== "edge")) {
      groups.push(group);
      group = [];
    }
    group.push(piece);
    if (breaksAfter(piece, next) && !(next?.kind === "edge" && !next.isOpen)) {
      groups.push(group);
      group = [];
    }
  });
  if (group.length) groups.push(group);
  return groups;
};
const sum = (pieces: Piece[]): number => pieces.reduce((all, piece) => all + widthOf(piece), 0);
/** Without the spaces at its end, which take no room. */
const seen = (pieces: Piece[]): number => {
  let end = pieces.length;
  let hidden = 0;
  for (; end > 0; end--) {
    const piece = pieces[end - 1];
    if (isSpace(piece)) hidden += widthOf(piece);
    else if (piece.kind !== "edge" || widthOf(piece)) break;
  }
  return sum(pieces) - hidden;
};

const mayBreakWords = (style: Style): "anywhere" | "word" | null =>
  style.get("overflow-wrap") === "anywhere" || style.get("word-break") === "break-all" ? "anywhere" : style.get("overflow-wrap") === "break-word" || style.get("word-break") === "break-word" ? "word" : null;

/** How narrow and how wide the text can be. */
export const textWidths = (pieces: Piece[], style: Style): { min: number; max: number } => {
  let [max, line]: [number, Piece[]] = [0, []];
  for (const piece of pieces) {
    if (piece.kind === "break") {
      max = Math.max(max, seen(line));
      line = [];
    } else line.push(piece);
  }
  max = Math.max(max, seen(line));
  const canSplit = (group: Piece[]) => group.every((piece) => piece.kind !== "letter" || mayBreakWords(piece.style) === "anywhere") && mayBreakWords(style) !== null;
  const min = Math.max(0, ...groupsOf(pieces).map((group) => (canSplit(group) || group.some((p) => p.kind === "letter" && mayBreakWords(p.style) === "anywhere") ? Math.max(...group.map(widthOf)) : seen(group))));
  return { min: Math.min(min, max), max };
};

const EPSILON = 0.01;
const breakInto = (pieces: Piece[], width: number): Piece[][] => {
  const lines: Piece[][] = [];
  let [line, used]: [Piece[], number] = [[], 0];
  const end = () => {
    lines.push(line);
    [line, used] = [[], 0];
  };
  for (const group of groupsOf(pieces)) {
    if (line.length && used + seen(group) > width + EPSILON) end();
    if (seen(group) > width + EPSILON && group.some((piece) => piece.kind === "letter" && mayBreakWords(piece.style))) {
      for (const piece of group) {
        if (line.length && used + widthOf(piece) > width + EPSILON && !isSpace(piece)) end();
        line.push(piece);
        used += widthOf(piece);
      }
      continue;
    }
    line.push(...group);
    used += sum(group);
    if (group.at(-1)?.kind === "break") end();
  }
  if (line.length) end();
  return lines;
};

/** Headings look better when their lines are about as long as each other: as narrow as possible without another line. */
const balanced = (pieces: Piece[], width: number): Piece[][] => {
  const lines = breakInto(pieces, width);
  if (lines.length < 2 || lines.length > 6) return lines;
  let [low, high] = [width / lines.length / 2, width];
  while (high - low > 0.5) {
    const middle = (low + high) / 2;
    if (breakInto(pieces, middle).length > lines.length) low = middle;
    else high = middle;
  }
  return breakInto(pieces, high);
};

/** Takes letters away until three dots fit behind them. */
const withDots = (line: Piece[], width: number, style: Style, element: Box["element"], fonts: Fonts): Piece[] => {
  const kept = [...line];
  while (kept.length && (kept.at(-1)!.kind === "break" || isSpace(kept.at(-1)!))) kept.pop();
  const from = [...kept].reverse().find((piece) => piece.kind === "letter");
  const own = from?.kind === "letter" ? from.style : style;
  const font = fonts.fontFor(0x2026, own, () => nameOf(element));
  const id = font.glyphOf(0x2026);
  const dots = (font.widthOf(id) * own.fontSize) / font.unitsPerEm;
  const closing: Piece[] = [];
  while (kept.length && sum(kept) + sum(closing) + dots > width + EPSILON) {
    const last = kept.pop()!;
    if (last.kind === "edge" && !last.isOpen) closing.unshift(last);
  }
  return [...kept, { kind: "letter", id, font, style: own, element, letter: "…", width: dots, isSpace: false, breaksAfter: false }, ...closing];
};

/** How far a style reaches above and below the baseline, with the room that its line height adds. Rounded the way Chromium does it. */
const reach = (style: Style, font: Font): { ascent: number; descent: number; above: number; below: number } => {
  const scale = style.fontSize / font.unitsPerEm;
  const [ascent, descent] = [Math.round(font.ascent * scale), Math.round(font.descent * scale)];
  const height = style.lineHeight ?? ascent + descent + Math.round(font.lineGap * scale);
  const lead = Math.floor((height - ascent - descent) / 2);
  return { ascent, descent, above: ascent + lead, below: height - ascent - lead };
};

export interface TextOptions {
  width: number;
  fonts: Fonts;
  /** Lays a box out that stands in the text. It has to know its size afterwards. */
  place: (box: Box) => void;
  /** From the top of a box to its baseline. */
  baselineOf: (box: Box) => number;
}

/** Breaks the text of a box into lines and puts every letter in its place. Returns how high it is. */
export const layoutLines = (box: Box, pieces: Piece[], { width, fonts, place, baselineOf }: TextOptions): number => {
  const { style, element } = box;
  if (!pieces.length) {
    box.lines = [];
    return 0;
  }
  const how = style.get("text-wrap-style");
  let lines = how === "balance" ? balanced(pieces, width) : breakInto(pieces, width);
  const isCut = style.get("overflow-x") !== "visible";
  const clamp = Number(style.get("line-clamp")) || 0;
  if (clamp && lines.length > clamp) {
    lines = lines.slice(0, clamp);
    lines[clamp - 1] = withDots(lines[clamp - 1], width, style, element, fonts);
  }
  if (isCut && style.get("text-overflow") === "ellipsis") lines = lines.map((line) => (seen(line) > width + EPSILON ? withDots(line, width, style, element, fonts) : line));

  const align = style.get("text-align").replace(/^-webkit-/, "");
  if (!/^(start|left|center|end|right|match-parent)$/.test(align)) throw new CannotDraw(`text-align: ${align} cannot be drawn (on ${nameOf(element)}).`);
  const main = reach(style, fonts.mainFont(style, () => nameOf(element)));
  /** Elements that began on a line before and go on. */
  let open: InlineBox[] = [];
  let top = 0;
  box.lines = lines.map((line, index): Line => {
    const free = width - seen(line);
    let x = free > 0 ? (align === "center" ? free / 2 : align === "end" || align === "right" ? free : 0) : 0;
    if (index === 0) x += style.length("text-indent", width) ?? 0;
    let { above, below } = main;
    const runs: GlyphRun[] = [];
    const areas: InlineArea[] = [];
    const atoms: Box[] = [];
    const starts = new Map<InlineBox, { x: number; isFirst: boolean }>(open.map((one) => [one, { x, isFirst: false }]));
    const include = (one: Style) => {
      const own = reach(one, fonts.mainFont(one, () => nameOf(element)));
      above = Math.max(above, own.above);
      below = Math.max(below, own.below);
    };
    let run: GlyphRun | null = null;
    for (const piece of line) {
      if (piece.kind === "break") continue;
      if (piece.kind === "letter") {
        if (!run || run.font !== piece.font || run.style !== piece.style || run.element !== piece.element) {
          run = { font: piece.font, style: piece.style, element: piece.element, glyphs: [], x, width: 0 };
          runs.push(run);
          if (piece.style !== style) include(piece.style);
          if (piece.style.get("vertical-align") !== "baseline" && piece.style !== style && piece.style.get("display") === "inline") throw new CannotDraw(`vertical-align: ${piece.style.get("vertical-align")} cannot be drawn in text (on ${nameOf(piece.element)}).`);
        }
        if (piece.id >= 0) run.glyphs.push({ id: piece.id, x });
        run.width = x + piece.width - run.x;
      } else if (piece.kind === "edge") {
        run = null;
        const { style: own } = piece.box;
        if (piece.isOpen) {
          starts.set(piece.box, { x: x + (own.length("margin-left", 0) ?? 0), isFirst: true });
          open = [...open, piece.box];
        } else {
          const start = starts.get(piece.box)!;
          areas.push({ box: piece.box, x: start.x, width: x + piece.width - (own.length("margin-right", 0) ?? 0) - start.x, isFirst: start.isFirst, isLast: true });
          open = open.filter((one) => one !== piece.box);
          starts.delete(piece.box);
        }
      } else {
        run = null;
        place(piece.box);
        piece.box.x = x + (piece.box.style.length("margin-left", 0) ?? 0);
        atoms.push(piece.box);
      }
      x += piece.width;
    }
    for (const [one, start] of starts) areas.push({ box: one, x: start.x, width: x - start.x, isFirst: start.isFirst, isLast: false });
    const outer = atoms.map((atom) => {
      const [before, after] = [atom.style.length("margin-top", 0) ?? 0, atom.style.length("margin-bottom", 0) ?? 0];
      const height = before + atom.height + after;
      const align = atom.style.get("vertical-align");
      // The middle of a box goes to half the height of an x above the baseline.
      const x = main.ascent && fonts.mainFont(style, () => nameOf(element));
      const half = x ? ((x.xHeight / x.unitsPerEm) * style.fontSize) / 2 : 0;
      const up = align === "middle" ? height / 2 + half : align === "baseline" ? before + baselineOf(atom) : null;
      if (up === null && !/^(top|bottom)$/.test(align)) throw new CannotDraw(`vertical-align: ${align} cannot be drawn (on ${nameOf(atom.element)}).`);
      return { atom, before, height, align, up };
    });
    for (const { height, up } of outer) {
      if (up === null) below = Math.max(below, height - above);
      else {
        above = Math.max(above, up);
        below = Math.max(below, height - up);
      }
    }
    for (const { atom, before, height, align, up } of outer) atom.y = top + before + (up !== null ? above - up : align === "top" ? 0 : above + below - height);
    const made: Line = { top, height: above + below, baseline: top + above, runs, areas: areas.reverse(), atoms };
    top += made.height;
    return made;
  });
  return top;
};
