import type { Contour } from "../font/glyphs.ts";

/** Closed shapes made of straight lines: x and y of every point, one after the other. */
export type Shape = number[][];
/** a, b, c, d, e, f as in SVG. */
export type Matrix = readonly [number, number, number, number, number, number];

/** Curves become so many lines that nobody sees them: no more than this far from the curve, in pixels. */
const FAR = 0.05;
const stepsFor = (bend: number): number => Math.max(1, Math.min(64, Math.ceil(Math.sqrt(bend / FAR))));

export const addQuadratic = (to: number[], x0: number, y0: number, x1: number, y1: number, x2: number, y2: number): void => {
  const steps = stepsFor(Math.hypot(x0 - 2 * x1 + x2, y0 - 2 * y1 + y2) / 4);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const s = 1 - t;
    to.push(s * s * x0 + 2 * s * t * x1 + t * t * x2, s * s * y0 + 2 * s * t * y1 + t * t * y2);
  }
};
export const addCubic = (to: number[], x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, x3: number, y3: number): void => {
  const steps = stepsFor(Math.max(Math.hypot(x0 - 2 * x1 + x2, y0 - 2 * y1 + y2), Math.hypot(x1 - 2 * x2 + x3, y1 - 2 * y2 + y3)) * 0.75);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const s = 1 - t;
    const [a, b, c, d] = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t];
    to.push(a * x0 + b * x1 + c * x2 + d * x3, a * y0 + b * y1 + c * y2 + d * y3);
  }
};

/** The outline of a glyph with its origin at x and y. Between two points beside the line there is one on it, which fonts leave out. */
export const glyphShape = (contours: Contour[], scale: number, x: number, y: number): Shape =>
  contours.flatMap((contour) => {
    if (contour.length < 2) return [];
    const all = contour.flatMap((point, i) => {
      const next = contour[(i + 1) % contour.length];
      return point.isOn || next.isOn ? [point] : [point, { x: (point.x + next.x) / 2, y: (point.y + next.y) / 2, isOn: true }];
    });
    const first = all.findIndex(({ isOn }) => isOn);
    const at = (i: number) => {
      const point = all[(first + i) % all.length];
      return { x: x + point.x * scale, y: y - point.y * scale, isOn: point.isOn };
    };
    const line: number[] = [at(0).x, at(0).y];
    for (let i = 1; i <= all.length; i++) {
      const point = at(i);
      if (point.isOn) line.push(point.x, point.y);
      else {
        const end = at(++i);
        addQuadratic(line, line.at(-2)!, line.at(-1)!, point.x, point.y, end.x, end.y);
      }
    }
    return [line];
  });

export interface Corner { x: number; y: number }
export type Corners = readonly [topLeft: Corner, topRight: Corner, bottomRight: Corner, bottomLeft: Corner];
export interface Rect { x: number; y: number; width: number; height: number }
export const SHARP: Corners = [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }];

/** Corners that would meet become smaller together, so a very large radius gives a pill. */
export const fitting = (corners: Corners, { width, height }: Rect): Corners => {
  const [a, b, c, d] = corners;
  const by = Math.min(1, ...[[width, a.x + b.x], [width, c.x + d.x], [height, a.y + d.y], [height, b.y + c.y]].map(([room, both]) => (both > 0 ? room / both : 1)));
  return corners.map(({ x, y }) => ({ x: x * by, y: y * by })) as unknown as Corners;
};

const arc = (to: number[], cx: number, cy: number, { x, y }: Corner, from: number): void => {
  if (!x || !y) {
    to.push(cx, cy);
    return;
  }
  const steps = Math.max(2, Math.min(90, Math.ceil(Math.sqrt(Math.max(x, y)) * 3)));
  for (let i = 0; i <= steps; i++) {
    const angle = from + ((Math.PI / 2) * i) / steps;
    to.push(cx + x * Math.cos(angle), cy + y * Math.sin(angle));
  }
};
/** A rectangle with round corners, clockwise, or the other way round for a hole. */
export const roundedRect = ({ x, y, width, height }: Rect, [a, b, c, d]: Corners = SHARP, isHole = false): number[] => {
  const line: number[] = [];
  arc(line, x + a.x, y + a.y, a, Math.PI);
  arc(line, x + width - b.x, y + b.y, b, Math.PI * 1.5);
  arc(line, x + width - c.x, y + height - c.y, c, 0);
  arc(line, x + d.x, y + height - d.y, d, Math.PI / 2);
  if (!isHole) return line;
  const back: number[] = [];
  for (let i = line.length - 2; i >= 0; i -= 2) back.push(line[i], line[i + 1]);
  return back;
};
export const moved = (shape: Shape, [a, b, c, d, e, f]: Matrix): Shape =>
  shape.map((line) => line.map((_, i) => (i % 2 ? b * line[i - 1] + d * line[i] + f : a * line[i] + c * line[i + 1] + e)));
