import { CannotDraw } from "../cannot-draw.ts";
import { nameOf, type CardElement } from "../element-tree.ts";
import type { Sides } from "../layout/box.ts";
import type { Pixels } from "../picture/pixels.ts";
import type { Cascade, Style } from "../style/cascade.ts";
import { addressOf } from "../style/shorthands.ts";
import { split } from "../style/split.ts";
import type { Canvas } from "./canvas.ts";
import { readGradient } from "./gradient.ts";
import { both, maskOf } from "./mask.ts";
import { roundedRect, type Corners, type Rect } from "./path.ts";
import { scaledPicture } from "./placed-picture.ts";
import { shrunk, shrunkCorners, SIDES, snapped } from "./rects.ts";
import { innerShadow, shadow as outerShadow, shadowOf } from "./shadows.ts";

/** What everything is drawn with. */
export interface Brush { canvas: Canvas; cascade: Cascade; pictureOf: (address: string, element: CardElement) => Pixels }

const sameOnAllSides = (values: unknown[]) => values.every((value) => String(value) === String(values[0]));

export const fillBackground = ({ canvas, pictureOf }: Brush, style: Style, rect: Rect, corners: Corners, inner: Rect, element: CardElement, border: Sides = { top: 0, right: 0, bottom: 0, left: 0 }): void => {
  const clips = split(style.get("background-clip"), ",");
  const areaOf = (clip: string) => {
    if (clip === "text") throw new CannotDraw(`a background that is cut to the text cannot be drawn (on ${nameOf(element)}).`);
    if (clip === "content-box") throw new CannotDraw(`background-clip: content-box cannot be drawn (on ${nameOf(element)}).`);
    return clip === "padding-box" ? maskOf([roundedRect(inner, shrunkCorners(corners, border))], canvas) : maskOf([roundedRect(rect, corners)], canvas);
  };
  const color = style.color("background-color");
  if (color[3]) canvas.fill(areaOf(clips.at(-1)!), color);
  const images = split(style.get("background-image"), ",");
  const [sizes, positions, repeats] = ["size", "position", "repeat"].map((name) => split(style.get(`background-${name}`), ","));
  [...images.keys()].reverse().forEach((i) => {
    const image = images[i];
    if (image === "none") return;
    const [size, position, repeat] = [sizes, positions, repeats].map((all) => all[i % all.length]);
    const mask = areaOf(clips[i % clips.length]);
    const address = addressOf(image);
    if (!address) {
      if (!/^(auto|100%( 100%)?|cover|contain)$/.test(size)) throw new CannotDraw(`background-size: ${size} for a gradient cannot be drawn (on ${nameOf(element)}).`);
      canvas.fill(mask, readGradient(image, inner, style));
      return;
    }
    const pixels = pictureOf(address, element);
    if (size !== "cover" && size !== "contain" && repeat !== "no-repeat") throw new CannotDraw(`a background picture that is repeated cannot be drawn (on ${nameOf(element)}). Say cover, contain, or no-repeat.`);
    const by = size === "contain" ? Math.min(inner.width / pixels.width, inner.height / pixels.height) : size === "cover" ? Math.max(inner.width / pixels.width, inner.height / pixels.height) : 1;
    if (!/^(cover|contain|auto)$/.test(size)) throw new CannotDraw(`background-size: ${size} cannot be drawn (on ${nameOf(element)}).`);
    scaledPicture(canvas, pixels, inner, { width: pixels.width * by, height: pixels.height * by }, position, style, mask);
  });
};

const line = (canvas: Canvas, element: CardElement, style: Style, outer: Rect, corners: Corners, border: Sides): void => {
  if (!SIDES.some((side) => border[side])) return;
  const shown = SIDES.filter((side) => border[side] && style.color(`border-${side}-color`)[3] > 0);
  if (!shown.length) return;
  for (const side of shown) {
    const kind = style.get(`border-${side}-style`);
    if (kind !== "solid") throw new CannotDraw(`a border that is "${kind}" cannot be drawn (on ${nameOf(element)}). A solid one works.`);
  }
  const inner = shrunk(outer, border);
  const ring = [roundedRect(outer, corners), ...(inner.width && inner.height ? [roundedRect(inner, shrunkCorners(corners, border), true)] : [])];
  const colors = SIDES.map((side) => style.color(`border-${side}-color`));
  const mask = maskOf(ring, canvas);
  if (sameOnAllSides(colors)) return canvas.fill(mask, colors[0]);
  const { x, y, width, height } = outer;
  const [right, bottom, ix, iy, ir, ib] = [x + width, y + height, inner.x, inner.y, inner.x + inner.width, inner.y + inner.height];
  const parts = { top: [x, y, right, y, ir, iy, ix, iy], right: [right, y, right, bottom, ir, ib, ir, iy], bottom: [right, bottom, x, bottom, ix, ib, ir, ib], left: [x, bottom, x, y, ix, iy, ix, ib] };
  for (const side of shown) {
    const part = maskOf([parts[side]], canvas);
    if (mask && part) canvas.fill(both(mask, part), style.color(`border-${side}-color`));
  }
};

/** Shadow, background, line, and shadow inside, in this order. */
export const decorate = (brush: Brush, element: CardElement, style: Style, rect: Rect, corners: Corners, border: Sides): void => {
  const { canvas } = brush;
  if (!rect.width || !rect.height) return;
  const outer = snapped(rect);
  const shadows = style.get("box-shadow") === "none" ? [] : split(style.get("box-shadow"), ",").map((text) => shadowOf(text, style)).reverse();
  for (const shadow of shadows) if (!shadow.isInset) outerShadow(canvas, outer, corners, shadow);
  fillBackground(brush, style, outer, corners, shrunk(outer, border), element, border);
  for (const shadow of shadows) if (shadow.isInset) innerShadow(canvas, shrunk(outer, border), shrunkCorners(corners, border), shadow);
  line(canvas, element, style, outer, corners, border);
  const outline = style.length("outline-width") ?? 0;
  if (outline && style.color("outline-color")[3]) throw new CannotDraw(`an outline cannot be drawn (on ${nameOf(element)}). Use Modifier.border().`);
};
