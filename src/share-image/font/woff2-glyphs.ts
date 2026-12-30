import { Reader } from "./reader.ts";
import type { Contour, Glyph, GlyphPart, GlyphPoint } from "./glyphs.ts";

/** How the two steps of a point are packed: bytes behind the flag, bits for x and y, what to add to them, and their signs. */
const triplet = (flag: number, more: Reader): [dx: number, dy: number] => {
  const sign = (bit: number, value: number) => (bit & 1 ? value : -value);
  if (flag < 10) return [0, sign(flag, ((flag & 14) << 7) + more.u8())];
  if (flag < 20) return [sign(flag, (((flag - 10) & 14) << 7) + more.u8()), 0];
  if (flag < 84) {
    const [kind, byte] = [flag - 20, more.u8()];
    return [sign(flag, 1 + (kind & 0x30) + (byte >> 4)), sign(flag >> 1, 1 + ((kind & 0x0c) << 2) + (byte & 15))];
  }
  if (flag < 120) {
    const kind = flag - 84;
    return [sign(flag, 1 + (Math.floor(kind / 12) << 8) + more.u8()), sign(flag >> 1, 1 + (((kind % 12) >> 2) << 8) + more.u8())];
  }
  if (flag < 124) {
    const [a, b, c] = [more.u8(), more.u8(), more.u8()];
    return [sign(flag, (a << 4) + (b >> 4)), sign(flag >> 1, ((b & 15) << 8) + c)];
  }
  return [sign(flag, more.u16()), sign(flag >> 1, more.u16())];
};

/** The glyphs of a WOFF2 file, whose table is taken apart into seven streams so that it packs better. */
export const readPackedGlyphs = (table: Uint8Array, readParts: (reader: Reader) => { parts: GlyphPart[]; hasInstructions: boolean }): Glyph[] => {
  const head = new Reader(table, 4);
  const count = head.u16();
  head.u16();
  const sizes = Array.from({ length: 7 }, () => head.u32());
  let at = head.at;
  const [contours, pointCounts, flags, points, composites, boxes, instructions] = sizes.map((size) => {
    const stream = new Reader(table.subarray(at, at + size));
    at += size;
    return stream;
  });
  // Which glyphs say how large they are. The size of the others follows from their points.
  const hasBox = boxes.take(((count + 31) >> 5) << 2);
  return Array.from({ length: count }, (_, id): Glyph => {
    if (hasBox[id >> 3] & (0x80 >> (id & 7))) boxes.take(8);
    const number = contours.i16();
    if (number === 0) return { contours: [], parts: [] };
    if (number < 0) {
      const { parts, hasInstructions } = readParts(composites);
      if (hasInstructions) instructions.take(points.u255());
      return { contours: [], parts };
    }
    const lengths = Array.from({ length: number }, () => pointCounts.u255());
    let [x, y] = [0, 0];
    const made = lengths.map((length): Contour => {
      const contour: GlyphPoint[] = [];
      for (let i = 0; i < length; i++) {
        const flag = flags.u8();
        const [dx, dy] = triplet(flag & 127, points);
        contour.push({ x: (x += dx), y: (y += dy), isOn: flag < 128 });
      }
      return contour;
    });
    instructions.take(points.u255());
    return { contours: made, parts: [] };
  });
};
