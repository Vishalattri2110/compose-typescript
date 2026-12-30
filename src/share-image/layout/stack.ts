import { CannotDraw } from "../cannot-draw.ts";
import { nameOf } from "../element-tree.ts";
import { across, isAuto, type Box } from "./box.ts";
import type { Layout } from "./layout.ts";
import { innerEdges, type Room } from "./sizes.ts";

/** Blocks below each other. The margins between two of them are not added up: the larger one counts. */
export const stack = (layout: Layout, box: Box, width: number, height: Room, at: { x: number; y: number }): number => {
  const { sizes } = layout;
  let [y, margin, isFirst] = [0, 0, true];
  const holds = innerEdges(box) > 0 || box.style.get("overflow-x") !== "visible" || box.style.get("display") !== "block" || box.element.tag === "body";
  for (const child of box.children) {
    const own = sizes.prepare(child, width);
    layout.place(child, sizes.widthIn(child, width, true, sizes.heightOf(child, height)), sizes.heightOf(child, height));
    if (isFirst && !holds && own.top) throw new CannotDraw(`a margin at the top of ${nameOf(child.element)} would move the box around it. Use a Column with a padding or a gap.`);
    y += isFirst ? own.top : Math.max(margin, own.top) + Math.min(0, margin, own.top);
    const free = width - child.width - across(own);
    const [left, right] = [isAuto(child.style, "left"), isAuto(child.style, "right")];
    child.x = at.x + own.left + (free > 0 && left ? (right ? free / 2 : free) : 0);
    child.y = at.y + y;
    y += child.height;
    [margin, isFirst] = [own.bottom, false];
  }
  return y + margin;
};
