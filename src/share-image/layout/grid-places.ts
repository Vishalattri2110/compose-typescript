import { CannotDraw } from "../cannot-draw.ts";
import type { Box } from "./box.ts";
import { readTracks, type Track } from "./tracks.ts";

/** Which column and row every child of a grid is in. */
export const gridOf = (box: Box, room: number | undefined, widest: number): { tracks: Track[]; places: { column: number; row: number; span: number }[]; rows: number } => {
  const { style } = box;
  const gap = style.length("column-gap", room) ?? 0;
  const tracks = readTracks(style.get("grid-template-columns"), style, room ?? (/auto-fi/.test(style.get("grid-template-columns")) ? widest : undefined), gap);
  const areas = style.get("grid-template-areas");
  if (areas !== "none" && /["']\s*["']|[\w-]+\s+[\w-]+/.test(areas)) throw new CannotDraw(`grid-template-areas: ${areas} cannot be drawn.`);
  if (style.get("grid-auto-flow") !== "row") throw new CannotDraw(`grid-auto-flow: ${style.get("grid-auto-flow")} cannot be drawn.`);
  if (!tracks.length) tracks.push({ min: "auto", max: "auto", share: 0 });
  let [column, row] = [0, 0];
  const places = box.children.map(({ style: own }) => {
    // Everything in a Box is in the same place.
    if (areas !== "none" && own.get("grid-area") !== "auto") return { column: 0, row: 0, span: 1 };
    const wanted = own.get("grid-column-span");
    const span = wanted === "all" ? tracks.length : Math.min(tracks.length, Number(wanted));
    if (column + span > tracks.length) [column, row] = [0, row + 1];
    const place = { column, row, span };
    column += span;
    return place;
  });
  return { tracks, places, rows: Math.max(0, ...places.map((place) => place.row + 1)) };
};
