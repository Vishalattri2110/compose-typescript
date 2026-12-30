import { CannotDraw } from "../cannot-draw.ts";
import { nameOf, type CardElement } from "../element-tree.ts";
import type { GlyphRun, InlineArea, Line } from "../layout/box.ts";
import type { Style } from "../style/cascade.ts";
import { split } from "../style/split.ts";
import type { Canvas } from "./canvas.ts";
import { decorate, type Brush } from "./decoration.ts";
import { cut, maskOf } from "./mask.ts";
import { glyphShape, roundedRect } from "./path.ts";
import { cornersOf, SIDES } from "./rects.ts";

/** Every browser makes the edges of letters a little stronger than they are, or small text would look thin. */
const EDGE = 0.75;
/** Below, above, or through a text. `isAbove`: in front of the letters. */
interface TextLine { kind: string; style: Style; isAbove: boolean }

const drawArea = (brush: Brush, { box: { style }, x: left, width, isFirst, isLast }: InlineArea, line: Line, x: number, y: number, element: CardElement): void => {
  const run = line.runs.find((one) => one.style === style) ?? line.runs.find((one) => one.x >= left - 0.01);
  if (!run) return;
  const scale = style.fontSize / run.font.unitsPerEm;
  const side = (name: string) => style.length(name, 0) ?? 0;
  const border = { top: side("border-top-width"), bottom: side("border-bottom-width"), left: isFirst ? side("border-left-width") : 0, right: isLast ? side("border-right-width") : 0 };
  const above = Math.round(run.font.ascent * scale) + side("padding-top") + border.top;
  const below = Math.round(run.font.descent * scale) + side("padding-bottom") + border.bottom;
  const rect = { x: x + left, y: y + line.baseline - above, width, height: above + below };
  const [a, b, c, d] = cornersOf(style, rect);
  const none = { x: 0, y: 0 };
  decorate(brush, element, style, rect, [isFirst ? a : none, isLast ? b : none, isLast ? c : none, isFirst ? d : none], border);
};

/** Backgrounds and lines around a part of a text. */
export const drawAreas = (brush: Brush, line: Line, x: number, y: number): void => {
  for (const area of line.areas) {
    const { style, element } = area.box;
    if (style.get("visibility") !== "visible") continue;
    const hasLook = style.color("background-color")[3] || style.get("background-image") !== "none" || style.get("box-shadow") !== "none" || SIDES.some((side) => style.length(`border-${side}-width`));
    if (hasLook) drawArea(brush, area, line, x, y, element);
  }
};

/** Lines come from every element around the text, up to the block, each with the color and the size of the element that has them. */
const decorations = (styleOf: (element: CardElement) => Style, { element, style }: GlyphRun): TextLine[] => {
  const all: TextLine[] = [];
  for (const word of split(style.get("text-decoration-line"), " ")) if (word !== "none") all.push({ kind: word, style, isAbove: word === "line-through" });
  for (let up = element.parent; up && up.tag !== "html"; up = up.parent) {
    const own = styleOf(up);
    for (const word of split(own.get("text-decoration-line"), " ")) if (word !== "none") all.push({ kind: word, style: own, isAbove: word === "line-through" });
    if (/^(inline-|absolute)/.test(own.get("display"))) break;
  }
  return all;
};

const textLine = (canvas: Canvas, run: GlyphRun, { kind, style }: { kind: string; style: Style }, x: number, baseline: number, scale: number): void => {
  if (style.get("text-decoration-style") !== "solid") throw new CannotDraw(`a line below text that is "${style.get("text-decoration-style")}" cannot be drawn (on ${nameOf(run.element)}).`);
  const said = style.length("text-decoration-thickness", run.style.fontSize);
  const { underline, strike } = run.font;
  const thick = Math.max(1, Math.round(said ?? (kind === "line-through" ? strike.thickness : underline.thickness) * scale));
  const offset = style.length("text-underline-offset", run.style.fontSize);
  const top = kind === "underline" ? baseline + Math.round(offset ?? Math.max(1, -underline.at * scale - thick / 2)) : kind === "overline" ? baseline - Math.round(run.font.ascent * scale) : baseline - Math.round(strike.at * scale + thick / 2);
  const bar = maskOf([roundedRect({ x: x + run.x, y: top, width: run.width, height: thick })], canvas);
  if (!bar) return;
  // A line stops where a letter reaches below it, as in browsers.
  if (kind === "underline") {
    const gap = Math.max(1, thick);
    for (const { id, x: at } of run.glyphs) {
      const contours = run.font.outlineOf(id);
      if (!contours.some((contour) => contour.some((point) => -point.y * scale > top - baseline))) continue;
      const [low, high] = [top - gap / 2 - baseline, top + thick + gap / 2 - baseline];
      const crossing = glyphShape(contours, scale, x + at, 0).flatMap((shape) => shape.flatMap((_, i) => {
        if (i % 2) return [];
        const [ax, ay, bx, by] = [shape[i], shape[i + 1], shape[(i + 2) % shape.length], shape[(i + 3) % shape.length]];
        if (Math.max(ay, by) < low || Math.min(ay, by) > high) return [];
        const cross = (v: number) => (ay === by ? ax : ax + ((Math.max(low, Math.min(high, v)) - ay) / (by - ay)) * (bx - ax));
        return [cross(Math.min(ay, by) < low ? low : ay), cross(Math.max(ay, by) > high ? high : by)];
      }));
      if (!crossing.length) continue;
      const [from, to] = [Math.min(...crossing) - gap, Math.max(...crossing) + gap];
      const hole = maskOf([roundedRect({ x: from, y: top, width: to - from, height: thick })], canvas);
      if (hole) cut(bar, hole);
    }
  }
  const color = style.color("text-decoration-color");
  canvas.fill(bar, color);
};

export const drawText = (brush: Brush, line: Line, x: number, y: number): void => {
  const { canvas, cascade } = brush;
  /** Asked for once for each element around the text. */
  const known = new Map<CardElement, Style>();
  const styleOf = (element: CardElement): Style => {
    let style = known.get(element);
    if (!style) known.set(element, (style = cascade.styleOf(element, element.parent ? styleOf(element.parent) : null)));
    return style;
  };
  const baseline = Math.round(y + line.baseline);
  for (const run of line.runs) {
    if (run.style.get("visibility") !== "visible") continue;
    const color = run.style.color("text-fill");
    const scale = run.style.fontSize / run.font.unitsPerEm;
    const below = decorations(styleOf, run);
    for (const one of below) if (!one.isAbove) textLine(canvas, run, one, x, baseline, scale);
    for (const { id, x: at } of run.glyphs) {
      const contours = run.font.outlineOf(id);
      const mask = contours.length ? maskOf(glyphShape(contours, scale, x + at, baseline), canvas) : null;
      if (mask) for (let i = 0; i < mask.data.length; i++) mask.data[i] **= EDGE;
      canvas.fill(mask, color);
    }
    for (const one of below) if (one.isAbove) textLine(canvas, run, one, x, baseline, scale);
  }
};
