import { Reader } from "./reader.ts";
import type { Contour } from "./glyphs.ts";

interface Axis { tag: string; min: number; normal: number; max: number }

export const readAxes = (fvar: Uint8Array | undefined): Axis[] => {
  if (!fvar) return [];
  const head = new Reader(fvar, 4);
  const [start, , count, size] = [head.u16(), head.u16(), head.u16(), head.u16()];
  return Array.from({ length: count }, (_, i) => {
    const axis = new Reader(fvar, start + i * size);
    return { tag: axis.text(4), min: (axis.u32() | 0) / 65536, normal: (axis.u32() | 0) / 65536, max: (axis.u32() | 0) / 65536 };
  });
};

/** Where on every axis: -1 at its lowest value, 0 at the normal one, and 1 at the highest, bent the way "avar" says. */
export const positionOn = (axes: Axis[], avar: Uint8Array | undefined, wanted: Record<string, number>): number[] => {
  const bend = avar && new Reader(avar, 8);
  return axes.map(({ tag, min, normal, max }) => {
    const value = Math.min(max, Math.max(min, wanted[tag] ?? normal));
    let at = value < normal ? (value - normal) / (normal - min) : value > normal ? (value - normal) / (max - normal) : 0;
    if (!bend) return at;
    const steps = Array.from({ length: bend.u16() }, () => [bend.f16(), bend.f16()]);
    for (let i = 1; i < steps.length; i++) {
      const [[from, a], [to, b]] = [steps[i - 1], steps[i]];
      if (at >= from && at <= to && to > from) {
        at = a + ((at - from) / (to - from)) * (b - a);
        break;
      }
    }
    return at;
  });
};

/** How much a change counts here. It is full at its peak, and nothing where its region ends. */
const share = (at: number, start: number, peak: number, end: number): number => {
  if (peak === 0 || at === peak) return 1;
  if (at <= start || at >= end || start > peak || peak > end || (start < 0 && end > 0)) return at === peak ? 1 : 0;
  return at < peak ? (at - start) / (peak - start) : (end - at) / (end - peak);
};

/** Which points a change is about. null means all of them. */
const readPointNumbers = (reader: Reader): number[] | null => {
  let count = reader.u8();
  if (!count) return null;
  if (count & 128) count = ((count & 127) << 8) | reader.u8();
  const points: number[] = [];
  let point = 0;
  while (points.length < count) {
    const run = reader.u8();
    for (let i = (run & 127) + 1; i > 0 && points.length < count; i--) points.push((point += run & 128 ? reader.u16() : reader.u8()));
  }
  return points;
};
const readDeltas = (reader: Reader, count: number): Float64Array => {
  const deltas = new Float64Array(count);
  for (let i = 0; i < count;) {
    const run = reader.u8();
    for (let n = (run & 63) + 1; n > 0 && i < count; n--, i++) deltas[i] = run & 128 ? 0 : run & 64 ? reader.i16() : reader.i8();
  }
  return deltas;
};

/** Points that a change does not name move with their neighbors on the outline. */
const fillBetween = (before: number[], deltas: Float64Array, named: Uint8Array, start: number, end: number): void => {
  const known: number[] = [];
  for (let i = start; i <= end; i++) if (named[i]) known.push(i);
  if (!known.length) return;
  known.forEach((from, k) => {
    const to = known[(k + 1) % known.length];
    const [low, high] = before[from] <= before[to] ? [from, to] : [to, from];
    for (let i = from === end ? start : from + 1; i !== to; i = i === end ? start : i + 1) {
      if (known.length === 1) deltas[i] = deltas[from];
      else if (before[low] === before[high]) deltas[i] = deltas[low] === deltas[high] ? deltas[low] : 0;
      else if (before[i] <= before[low]) deltas[i] = deltas[low];
      else if (before[i] >= before[high]) deltas[i] = deltas[high];
      else deltas[i] = deltas[low] + ((before[i] - before[low]) / (before[high] - before[low])) * (deltas[high] - deltas[low]);
    }
  });
};

/**
 * Moves the points of a glyph to where they are at this position. `points` are those of the outlines, or one for each part, followed by the four
 * that stand for its sides. Returns by how much the right side moved, which is what the glyph gets wider.
 */
export const createGlyphVariation = (gvar: Uint8Array, position: number[]) => {
  const head = new Reader(gvar, 4);
  const [axes, sharedCount, sharedAt, glyphs, flags, dataAt] = [head.u16(), head.u16(), head.u32(), head.u16(), head.u16(), head.u32()];
  const peaks = Array.from({ length: sharedCount }, (_, i) => {
    const reader = new Reader(gvar, sharedAt + i * axes * 2);
    return Array.from({ length: axes }, () => reader.f16());
  });
  const offsetOf = (i: number) => (flags & 1 ? new Reader(gvar).u32At(20 + i * 4) : new Reader(gvar).u16At(20 + i * 2) * 2);

  return (id: number, xs: number[], ys: number[], contours: Contour[]): number => {
    if (id >= glyphs) return 0;
    const [start, end] = [offsetOf(id), offsetOf(id + 1)];
    if (end <= start) return 0;
    const table = new Reader(gvar, dataAt + start).take(end - start);
    const reader = new Reader(table);
    const count = reader.u16();
    const data = new Reader(table, reader.u16());
    const shared = count & 0x8000 ? readPointNumbers(data) : null;
    const [originalX, originalY, total] = [[...xs], [...ys], xs.length];
    let before = 0;
    for (let i = 0; i < (count & 0xfff); i++) {
      const size = reader.u16();
      const index = reader.u16();
      const peak = index & 0x8000 ? Array.from({ length: axes }, () => reader.f16()) : peaks[index & 0xfff];
      if (!peak) throw new RangeError("a change has no peak");
      const [from, to] = index & 0x4000 ? [Array.from({ length: axes }, () => reader.f16()), Array.from({ length: axes }, () => reader.f16())] : [peak.map((p) => Math.min(0, p)), peak.map((p) => Math.max(0, p))];
      const weight = peak.reduce((all, p, axis) => all * share(position[axis], from[axis], p, to[axis]), 1);
      const own = data.from(data.at + before);
      before += size;
      if (!weight) continue;
      const points = index & 0x2000 ? readPointNumbers(own) : shared;
      const named = new Uint8Array(total);
      const read = () => {
        const packed = readDeltas(own, points?.length ?? total);
        const all = new Float64Array(total);
        packed.forEach((delta, n) => {
          const point = points ? points[n] : n;
          if (point >= total) return;
          named[point] = 1;
          all[point] = delta;
        });
        return all;
      };
      const [dx, dy] = [read(), read()];
      if (points) {
        let first = 0;
        for (const contour of contours) {
          fillBetween(originalX, dx, named, first, first + contour.length - 1);
          fillBetween(originalY, dy, named, first, first + contour.length - 1);
          first += contour.length;
        }
      }
      for (let n = 0; n < total; n++) {
        xs[n] += dx[n] * weight;
        ys[n] += dy[n] * weight;
      }
    }
    return xs[total - 3] - originalX[total - 3] - (xs[total - 4] - originalX[total - 4]);
  };
};
