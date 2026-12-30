import type { Sides } from "../layout/box.ts";
import type { Style } from "../style/cascade.ts";
import { split } from "../style/split.ts";
import { fitting, type Corners, type Rect } from "./path.ts";

export const SIDES = ["top", "right", "bottom", "left"] as const;

/** Edges lie on whole pixels, or a straight line would be gray. */
export const snapped = ({ x, y, width, height }: Rect): Rect => {
  const [left, top] = [Math.round(x), Math.round(y)];
  return { x: left, y: top, width: Math.round(x + width) - left, height: Math.round(y + height) - top };
};
export const shrunk = ({ x, y, width, height }: Rect, { top, right, bottom, left }: Sides): Rect => ({ x: x + left, y: y + top, width: Math.max(0, width - left - right), height: Math.max(0, height - top - bottom) });
export const shrunkCorners = ([a, b, c, d]: Corners, { top, right, bottom, left }: Sides): Corners => {
  const less = (corner: { x: number; y: number }, x: number, y: number) => ({ x: Math.max(0, corner.x - x), y: Math.max(0, corner.y - y) });
  return [less(a, left, top), less(b, right, top), less(c, right, bottom), less(d, left, bottom)];
};

export const cornersOf = (style: Style, { width, height }: Rect): Corners => {
  const corner = (name: string) => {
    const [x, y = x] = split(style.get(`border-${name}-radius`), " ");
    return { x: Math.max(0, style.lengthOf(x, width) ?? 0), y: Math.max(0, style.lengthOf(y, height) ?? 0) };
  };
  return fitting([corner("top-left"), corner("top-right"), corner("bottom-right"), corner("bottom-left")], { x: 0, y: 0, width, height });
};
