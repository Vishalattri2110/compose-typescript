import { across, down, isAuto, type Box, type Sides } from "./box.ts";
import type { Layout } from "./layout.ts";
import { innerEdges, outerEdges, type Room } from "./sizes.ts";

/** A child of a Row or a Column. `main` is its size in the direction of the box, with `base` before it grows or shrinks. */
export interface FlexItem {
  child: Box; margin: Sides; outer: number;
  base: number; least: number; most: number; main: number;
  cross: number; grow: number; shrink: number;
}

export const flexItems = (layout: Layout, box: Box, width: number, height: Room, { isRow, alignOf }: { isRow: boolean; alignOf: (child: Box) => string }): FlexItem[] => {
  const { sizes } = layout;
  const room = isRow ? width : height;
  return [...box.children].sort((a, b) => Number(a.style.get("order")) - Number(b.style.get("order"))).map((child) => {
    const margin = sizes.prepare(child, width);
    const isStretched = alignOf(child) === "stretch";
    const outer = isRow ? across(margin) : down(margin);
    let base: number;
    let least: number;
    let cross = 0;
    const said = child.style.get("flex-basis");
    const basis = said === "auto" || said === "content" ? null : child.style.lengthOf(said, room);
    if (isRow) {
      const own = sizes.said(child, "width", width);
      const { min, max } = sizes.contentWidths(child);
      const edges = outerEdges(child);
      const [tall, ratio] = [sizes.heightOf(child, height), sizes.ratioOf(child)];
      const natural = tall !== null && ratio ? sizes.byRatio(child, tall, "width", ratio) : max + edges;
      base = basis !== null ? Math.max(edges, child.style.get("box-sizing") === "border-box" ? basis : basis + edges) : own ?? natural;
      const isWhole = child.style.get("overflow-x") === "visible";
      const smallest = child.kind === "picture" || child.kind === "drawing" ? natural : min + edges;
      least = sizes.said(child, "min-width", width) ?? (isWhole ? Math.min(own ?? Infinity, smallest) : 0);
      least = Math.min(least, Math.max(sizes.said(child, "min-width", width) ?? 0, sizes.said(child, "max-width", width) ?? Infinity));
    } else {
      cross = isStretched && child.style.get("width") === "auto" && !isAuto(child.style, "left") && !isAuto(child.style, "right") && child.kind !== "picture" && child.kind !== "drawing"
        ? sizes.limited(child, "width", Math.max(0, width - across(margin)), width) : sizes.widthIn(child, width, false, sizes.heightOf(child, height));
      const own = sizes.heightOf(child, height);
      if (own !== null && basis === null) base = own;
      else {
        layout.place(child, cross, null);
        base = basis !== null ? Math.max(innerEdges(child), basis) : child.height;
      }
      const isWhole = child.style.get("overflow-y") === "visible";
      const natural = own ?? (basis !== null ? (layout.place(child, cross, null), child.height) : base);
      least = sizes.said(child, "min-height", height) ?? (isWhole ? natural : 0);
    }
    const most = sizes.said(child, isRow ? "max-width" : "max-height", room) ?? Infinity;
    return { child, margin, outer, base, least, most, main: Math.max(least, Math.min(most, base)), cross, grow: Number(child.style.get("flex-grow")), shrink: Number(child.style.get("flex-shrink")) };
  });
};

/** All of them in a row, with margins and gaps. */
export const lengthOf = (row: FlexItem[], mainGap: number): number => row.reduce((sum, { main, outer }) => sum + main + outer, 0) + mainGap * Math.max(0, row.length - 1);

/** Gives what is left to those that grow, and takes what is missing from those that shrink, until nobody goes over a limit. */
export const settle = (row: FlexItem[], size: number, mainGap: number): void => {
  const free = size - row.reduce((sum, { base, outer }) => sum + base + outer, 0) - mainGap * Math.max(0, row.length - 1);
  const grows = lengthOf(row, mainGap) < size;
  const open = new Set(row.filter((item) => (grows ? item.grow > 0 && item.base <= item.main : item.shrink > 0 && item.base >= item.main)));
  for (const item of open) item.main = item.base;
  for (let round = 0; open.size && round < 50; round++) {
    const left = size - row.reduce((sum, item) => sum + (open.has(item) ? item.base : item.main) + item.outer, 0) - mainGap * Math.max(0, row.length - 1);
    const factors = [...open].reduce((sum, { grow, shrink, base }) => sum + (grows ? grow : shrink * base), 0);
    const share = grows && factors < 1 ? Math.min(left, free * factors) : left;
    let over = 0;
    const wrong: [FlexItem, number][] = [];
    for (const item of open) {
      const target = item.base + (factors ? (share * (grows ? item.grow : item.shrink * item.base)) / factors : 0);
      const allowed = Math.max(item.least, Math.min(item.most, Math.max(0, target)));
      over += allowed - target;
      item.main = allowed;
      if (Math.abs(allowed - target) > 0.001) wrong.push([item, allowed - target]);
    }
    if (!wrong.length) return;
    for (const [item, by] of wrong) if (Math.abs(over) < 0.001 || Math.sign(by) === Math.sign(over)) open.delete(item);
  }
};
