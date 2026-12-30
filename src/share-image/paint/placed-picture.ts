import type { Box, Sides } from "../layout/box.ts";
import type { Pixels } from "../picture/pixels.ts";
import type { Style } from "../style/cascade.ts";
import { split } from "../style/split.ts";
import type { Canvas } from "./canvas.ts";
import { both, maskOf, type Mask } from "./mask.ts";
import { roundedRect, type Corners, type Rect } from "./path.ts";
import { scaled } from "./picture.ts";
import { shrunk, shrunkCorners, SIDES, snapped } from "./rects.ts";

export const scaledPicture = (canvas: Canvas, picture: Pixels, room: Rect, size: { width: number; height: number }, position: string, style: Style, mask: Mask | null): void => {
  const words = split(position, " ");
  const [px, py = "50%"] = words.length === 1 && /^(top|bottom)$/.test(words[0]) ? ["50%", words[0]] : words;
  const placed = (word: string, free: number) => (/^(left|top)$/.test(word) ? 0 : /^(right|bottom)$/.test(word) ? free : word === "center" ? free / 2 : style.lengthOf(word, free) ?? 0);
  const x = room.x + placed(px, room.width - size.width);
  const y = room.y + placed(py, room.height - size.height);
  // Only what is seen of it is worked out.
  const shown = snapped({ x: Math.max(room.x, x), y: Math.max(room.y, y), width: Math.min(room.x + room.width, x + size.width) - Math.max(room.x, x), height: Math.min(room.y + room.height, y + size.height) - Math.max(room.y, y) });
  if (shown.width <= 0 || shown.height <= 0 || !mask) return;
  const [sx, sy] = [picture.width / size.width, picture.height / size.height];
  const part = { x: (shown.x - x) * sx, y: (shown.y - y) * sy, width: shown.width * sx, height: shown.height * sy };
  const area = maskOf([roundedRect(shown)], canvas);
  canvas.fill(area && both(mask, area), scaled(picture, part, shown));
};

/** The picture of an Image, in the room inside of its edges. */
export const picture = (canvas: Canvas, box: Box, rect: Rect, corners: Corners): void => {
  const { style, picture: pixels } = box;
  const edges = Object.fromEntries(SIDES.map((side) => [side, box.border[side] + box.padding[side]])) as unknown as Sides;
  const room = snapped(shrunk(rect, edges));
  if (!pixels || !room.width || !room.height) return;
  const fit = style.get("object-fit");
  const [fx, fy] = [room.width / pixels.width, room.height / pixels.height];
  const by = fit === "cover" ? Math.max(fx, fy) : fit === "contain" ? Math.min(fx, fy) : fit === "scale-down" ? Math.min(1, fx, fy) : 1;
  const size = fit === "fill" ? { width: room.width, height: room.height } : { width: pixels.width * by, height: pixels.height * by };
  scaledPicture(canvas, pixels, room, size, style.get("object-position"), style, maskOf([roundedRect(room, shrunkCorners(corners, edges))], canvas));
};
