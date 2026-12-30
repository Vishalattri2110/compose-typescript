import { CannotDraw } from "../cannot-draw.ts";
import { nameOf } from "../element-tree.ts";
import { plainAlign, spread } from "./alignment.ts";
import { baselineOf } from "./baseline.ts";
import { across, down, isAuto, type Box } from "./box.ts";
import { flexItems, lengthOf, settle, type FlexItem } from "./flex-items.ts";
import type { Layout } from "./layout.ts";
import type { Room } from "./sizes.ts";

/** Children in a row or below each other, as in Row and Column. */
export const flex = (layout: Layout, box: Box, width: number, height: Room, at: { x: number; y: number }): number => {
  const { sizes } = layout;
  const { style } = box;
  const direction = style.get("flex-direction");
  const isRow = direction.startsWith("row");
  const [mainGap, crossGap] = isRow ? [style.length("column-gap", width) ?? 0, style.length("row-gap", height) ?? 0] : [style.length("row-gap", height) ?? 0, style.length("column-gap", width) ?? 0];
  const wraps = style.get("flex-wrap") !== "nowrap";
  if (wraps && !isRow) throw new CannotDraw(`a Column that wraps cannot be drawn (on ${nameOf(box.element)}).`);
  const room = isRow ? width : height;
  const alignOf = (child: Box) => plainAlign(child.style.get("align-self") === "auto" ? style.get("align-items") : child.style.get("align-self")).replace("normal", "stretch");

  const items = flexItems(layout, box, width, height, { isRow, alignOf });

  const rows: FlexItem[][] = [[]];
  let used = 0;
  for (const item of items) {
    const size = item.main + item.outer;
    if (wraps && rows.at(-1)!.length && used + mainGap + size > width + 0.01) {
      rows.push([]);
      used = 0;
    }
    used += size + (rows.at(-1)!.length ? mainGap : 0);
    rows.at(-1)!.push(item);
  }
  if (room !== undefined) for (const row of rows) settle(row, room, mainGap);

  // Now the other direction.
  const lines = rows.map((row) => {
    let [above, below, most] = [0, 0, 0];
    const placed = row.map((item) => {
      const { child, margin, main } = item;
      if (isRow) layout.place(child, main, sizes.heightOf(child, height));
      else layout.place(child, item.cross, main);
      const size = isRow ? child.height + down(margin) : child.width + across(margin);
      const baseline = isRow && alignOf(child) === "baseline" ? margin.top + (baselineOf(child) ?? child.height) : null;
      if (baseline !== null) {
        above = Math.max(above, baseline);
        below = Math.max(below, size - baseline);
      } else most = Math.max(most, size);
      return baseline;
    });
    return { row, baselines: placed, above, size: Math.max(most, above + below) };
  });
  const crossRoom = isRow ? height : width;
  const crossTotal = () => lines.reduce((sum, { size }) => sum + size, 0) + crossGap * Math.max(0, lines.length - 1);
  let [start, between] = [0, 0];
  if (crossRoom !== undefined) {
    if (!wraps) lines[0].size = crossRoom;
    else {
      const free = crossRoom - crossTotal();
      const how = style.get("align-content");
      if ((how === "normal" || how === "stretch") && free > 0) for (const line of lines) line.size += free / lines.length;
      else if (how !== "normal" && how !== "stretch") ({ start, between } = spread(how, free, lines.length));
    }
  }

  let crossAt = start;
  let longest = 0;
  for (const { row, baselines, above, size } of lines) {
    const total = lengthOf(row, mainGap);
    longest = Math.max(longest, total);
    const [before, after] = isRow ? (["left", "right"] as const) : (["top", "bottom"] as const);
    const free = (room ?? total) - total;
    const autos = row.reduce((sum, { child }) => sum + Number(isAuto(child.style, before)) + Number(isAuto(child.style, after)), 0);
    const isBack = direction.endsWith("reverse");
    const justify = plainAlign(style.get("justify-content"));
    const { start: first, between: more } = autos && free > 0 ? { start: 0, between: 0 } : spread(isBack && /^(normal|start)$/.test(justify) ? "end" : isBack && justify === "end" ? "start" : justify, free, row.length);
    let mainAt = first;
    (isBack ? [...row].reverse() : row).forEach((item) => {
      const { child, margin } = item;
      const extra = autos && free > 0 ? free / autos : 0;
      mainAt += margin[before] + (isAuto(child.style, before) ? extra : 0);
      const align = alignOf(child);
      const outer = isRow ? down(margin) : across(margin);
      const [side, other] = isRow ? (["top", "bottom"] as const) : (["left", "right"] as const);
      const isLoose = isAuto(child.style, side) || isAuto(child.style, other);
      if (isRow && align === "stretch" && child.style.get("height") === "auto" && !isLoose && child.kind !== "picture") {
        const tall = sizes.limited(child, "height", Math.max(0, size - outer), height);
        if (tall !== child.height) layout.place(child, child.width, tall);
      }
      const left = size - outer - (isRow ? child.height : child.width);
      const baseline = baselines[row.indexOf(item)];
      const by = isLoose && left > 0 ? (isAuto(child.style, side) ? (isAuto(child.style, other) ? left / 2 : left) : 0)
        : baseline !== null ? above - baseline : align === "center" ? left / 2 : align === "end" ? left : 0;
      const crossPlace = crossAt + margin[side] + by;
      child.x = at.x + (isRow ? mainAt : crossPlace);
      child.y = at.y + (isRow ? crossPlace : mainAt);
      mainAt += (isRow ? child.width : child.height) + margin[after] + (isAuto(child.style, after) ? extra : 0) + mainGap + more;
    });
    crossAt += size + crossGap + between;
  }
  return isRow ? crossTotal() : longest;
};
