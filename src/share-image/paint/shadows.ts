import { CannotDraw } from "../cannot-draw.ts";
import type { Style } from "../style/cascade.ts";
import type { Color } from "../style/colors.ts";
import { split } from "../style/split.ts";
import type { Canvas } from "./canvas.ts";
import { blur, cut, maskOf, type Mask } from "./mask.ts";
import { fitting, roundedRect, type Corners, type Rect } from "./path.ts";
import { shrunkCorners } from "./rects.ts";

const LARGEST_BLUR = 300;
export interface Shadow { x: number; y: number; blur: number; spread: number; color: Color; isInset: boolean }

export const shadowOf = (text: string, style: Style): Shadow => {
  const words = split(text, " ");
  const isInset = words.includes("inset");
  const lengths = words.filter((word) => /^([+-]?[\d.]|(calc|min|max|clamp)\()/.test(word)).map((word) => style.lengthOf(word) ?? 0);
  const color = words.find((word) => word !== "inset" && !/^([+-]?[\d.]|(calc|min|max|clamp)\()/.test(word));
  const [x = 0, y = 0, soft = 0, more = 0] = lengths;
  if (lengths.length < 2 || soft > LARGEST_BLUR) throw new CannotDraw(`the shadow "${text}" cannot be drawn.`);
  return { x, y, blur: soft, spread: more, color: color ? style.colorOf(color) : style.current, isInset };
};

/** A shape with soft edges. The mask goes beyond the picture, because what is out there shines into it. */
const softShape = (canvas: Canvas, shape: number[][], { x, y, width, height }: Rect, radius: number): Mask | null => {
  if (!radius) return maskOf(shape, canvas);
  const reach = Math.ceil(radius * 1.5) + 1;
  const [left, top] = [Math.floor(x) - reach, Math.floor(y) - reach];
  const size = { width: Math.ceil(width) + 2 * reach + 1, height: Math.ceil(height) + 2 * reach + 1 };
  if (size.width * size.height > 16_000_000) throw new CannotDraw("a shadow is too large.");
  const own = maskOf(shape.map((line) => line.map((v, i) => (i % 2 ? v - top : v - left))), size);
  if (!own) return null;
  const whole = new Float32Array(size.width * size.height);
  for (let row = 0; row < own.height; row++) whole.set(own.data.subarray(row * own.width, (row + 1) * own.width), (row + own.y) * size.width + own.x);
  return { ...blur({ x: 0, y: 0, ...size, data: whole }, radius / 2), x: left, y: top };
};

export const shadow = (canvas: Canvas, rect: Rect, corners: Corners, { x, y, blur: soft, spread, color }: Shadow): void => {
  if (!color[3]) return;
  const own = { x: rect.x + x - spread, y: rect.y + y - spread, width: rect.width + 2 * spread, height: rect.height + 2 * spread };
  if (own.width <= 0 || own.height <= 0) return;
  const grown = corners.map((corner) => ({ x: corner.x ? Math.max(0, corner.x + spread) : 0, y: corner.y ? Math.max(0, corner.y + spread) : 0 })) as unknown as Corners;
  const mask = softShape(canvas, [roundedRect(own, fitting(grown, own))], own, soft);
  // Below the box there is none, which matters when the box itself can be seen through.
  const hole = maskOf([roundedRect(rect, corners)], canvas);
  if (mask && hole) cut(mask, hole);
  canvas.fill(mask, color);
};

export const innerShadow = (canvas: Canvas, rect: Rect, corners: Corners, { x, y, blur: soft, spread, color }: Shadow): void => {
  if (!color[3]) return;
  const hole = { x: rect.x + x + spread, y: rect.y + y + spread, width: Math.max(0, rect.width - 2 * spread), height: Math.max(0, rect.height - 2 * spread) };
  const light = softShape(canvas, [roundedRect(hole, shrunkCorners(corners, { top: spread, right: spread, bottom: spread, left: spread }))], hole, soft);
  const mask = maskOf([roundedRect(rect, corners)], canvas);
  if (mask && light) cut(mask, light);
  canvas.fill(mask, color);
};
