import { plainAlign, spread } from "./alignment.ts";
import { across, down, isAuto, type Box } from "./box.ts";
import { gridOf } from "./grid-places.ts";
import type { Layout } from "./layout.ts";
import type { Room } from "./sizes.ts";
import { readTracks, sizeTracks, type Need } from "./tracks.ts";

/** Everything in columns and rows, as in Grid and Box. */
export const grid = (layout: Layout, box: Box, width: number, height: Room, at: { x: number; y: number }): number => {
  const { sizes: wanted } = layout;
  const { style } = box;
  const [columnGap, rowGap] = [style.length("column-gap", width) ?? 0, style.length("row-gap", height) ?? 0];
  const { tracks, places, rows } = gridOf(box, width, wanted.screen.width);
  const alignOf = (child: Box, axis: "align" | "justify") => {
    const own = plainAlign(child.style.get(`${axis}-self`));
    const said = own === "auto" ? plainAlign(style.get(`${axis}-items`)) : own;
    return said === "normal" ? (child.kind === "picture" || child.kind === "drawing" ? "start" : "stretch") : said;
  };
  const stretches = (how: string) => /^(normal|stretch)$/.test(how);
  const needs = box.children.map((child, i): Need => ({ from: places[i].column, span: places[i].span, ...wanted.outerWidths(child) }));
  const columns = sizeTracks(tracks, needs, columnGap, width, stretches(style.get("justify-content")));
  const spanOf = (sizes: number[], from: number, span: number, gap: number) => sizes.slice(from, from + span).reduce((sum, size) => sum + size, 0) + gap * Math.max(0, span - 1);

  const sized = box.children.map((child, i) => {
    const room = spanOf(columns, places[i].column, places[i].span, columnGap);
    const margin = wanted.prepare(child, room);
    const isLoose = isAuto(child.style, "left") || isAuto(child.style, "right");
    const own = wanted.widthIn(child, room, alignOf(child, "justify") === "stretch" && !isLoose, wanted.heightOf(child, undefined));
    layout.place(child, own, wanted.heightOf(child, undefined));
    return { room, margin, needs: child.style.get("contain").includes("size") && /%/.test(child.style.get("height")) ? 0 : child.height + down(margin) };
  });
  const said = readTracks(style.get("grid-template-rows"), style, height, rowGap);
  const [auto] = readTracks(style.get("grid-auto-rows"), style, height, rowGap);
  const rowTracks = Array.from({ length: Math.max(rows, said.length) }, (_, i) => said[i] ?? auto);
  const sizes = sizeTracks(rowTracks, sized.map(({ needs }, i) => ({ from: places[i].row, span: 1, min: needs, max: needs })), rowGap, height, stretches(style.get("align-content")));
  const used = sizes.reduce((sum, size) => sum + size, 0) + rowGap * Math.max(0, sizes.length - 1);

  const [x, y] = [spread(style.get("justify-content"), width - spanOf(columns, 0, columns.length, columnGap), columns.length), spread(style.get("align-content"), (height ?? used) - used, sizes.length)];
  box.children.forEach((child, i) => {
    const { column, row } = places[i];
    const { room, margin } = sized[i];
    const tall = sizes[row];
    const isPart = /%/.test(child.style.get("height") + child.style.get("max-height") + child.style.get("min-height"));
    const isFilled = alignOf(child, "align") === "stretch" && child.style.get("height") === "auto" && !isAuto(child.style, "top") && !isAuto(child.style, "bottom") && !wanted.ratioOf(child);
    if (isPart || (isFilled && Math.abs(tall - down(margin) - child.height) > 0.001)) {
      const own = isFilled ? wanted.limited(child, "height", Math.max(0, tall - down(margin)), tall) : wanted.heightOf(child, tall);
      const isLoose = isAuto(child.style, "left") || isAuto(child.style, "right");
      layout.place(child, wanted.widthIn(child, room, alignOf(child, "justify") === "stretch" && !isLoose, own), own);
    }
    const put = (free: number, how: string, before: boolean, after: boolean) => (before || after ? (before && after ? free / 2 : before ? free : 0) : how === "center" ? free / 2 : how === "end" ? free : 0);
    child.x = at.x + x.start + spanOf(columns, 0, column, columnGap) + (column ? columnGap : 0) + x.between * column + margin.left +
      put(room - child.width - across(margin), alignOf(child, "justify"), isAuto(child.style, "left"), isAuto(child.style, "right"));
    child.y = at.y + y.start + spanOf(sizes, 0, row, rowGap) + (row ? rowGap : 0) + y.between * row + margin.top +
      put(tall - child.height - down(margin), alignOf(child, "align"), isAuto(child.style, "top"), isAuto(child.style, "bottom"));
  });
  return used;
};
