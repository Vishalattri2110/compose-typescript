import { CannotDraw } from "../cannot-draw.ts";
import { nameOf } from "../element-tree.ts";
import { across, down, isAuto, type Box } from "./box.ts";
import type { Layout } from "./layout.ts";

/** Taken out of the flow: seen from the inner edge of the nearest box that has a position, which has to be the one around it. */
export const placeFree = (layout: Layout, child: Box, around: Box): void => {
  const { sizes } = layout;
  const { style } = child;
  const isAnchor = around.style.get("position") !== "static" || around.element.tag === "body" || around.style.get("translate") !== "none" || /paint|layout|strict|content/.test(around.style.get("contain"));
  if (!isAnchor) throw new CannotDraw(`${nameOf(child.element)} has the position "${style.get("position")}", but the box around it has none. Add Modifier.position("relative") there.`);
  const [width, height] = [around.width - across(around.border), around.height - down(around.border)];
  const margin = sizes.prepare(child, width);
  const side = (name: string, base: number) => style.length(name, base);
  const [left, right, top, bottom] = [side("left", width), side("right", width), side("top", height), side("bottom", height)];
  let tall = sizes.heightOf(child, height);
  if (tall === null && top !== null && bottom !== null && !sizes.ratioOf(child)) tall = sizes.limited(child, "height", Math.max(0, height - top - bottom - down(margin)), height);
  const fills = left !== null && right !== null && child.kind !== "picture" && child.kind !== "drawing";
  const wide = sizes.widthIn(child, width - (left ?? 0) - (right ?? 0), fills, tall);
  layout.place(child, sizes.said(child, "width", width) === null ? wide : sizes.limited(child, "width", sizes.said(child, "width", width)!, width), tall);
  if ((left === null && right === null) || (top === null && bottom === null)) throw new CannotDraw(`${nameOf(child.element)} is taken out of the flow without a place. Say top or bottom, and left or right.`);
  const loose = (before: number | null, after: number | null, size: number, room: number, edge: number, isMiddle: boolean) =>
    before !== null ? before + edge + (after !== null && isMiddle ? Math.max(0, (room - before - after - size) / 2) : 0) : room - after! - size - edge;
  child.x = around.border.left + loose(left, right, child.width, width, left !== null ? margin.left : margin.right, isAuto(style, "left") && isAuto(style, "right"));
  child.y = around.border.top + loose(top, bottom, child.height, height, top !== null ? margin.top : margin.bottom, isAuto(style, "top") && isAuto(style, "bottom"));
};
