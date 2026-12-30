import { Reader } from "./reader.ts";

export interface GlyphPoint { x: number; y: number; isOn: boolean }
export type Contour = GlyphPoint[];
/** Another glyph inside this one, such as an accent: moved by x and y, and turned or scaled by the four numbers. */
export interface GlyphPart { id: number; x: number; y: number; matrix: readonly [number, number, number, number] }
export interface Glyph { contours: Contour[]; parts: GlyphPart[] }

const MOST_PARTS = 64;

export const readParts = (reader: Reader): { parts: GlyphPart[]; hasInstructions: boolean } => {
  const parts: GlyphPart[] = [];
  for (;;) {
    const flags = reader.u16();
    const id = reader.u16();
    const [x, y] = flags & 1 ? [reader.i16(), reader.i16()] : [reader.i8(), reader.i8()];
    let matrix: GlyphPart["matrix"] = [1, 0, 0, 1];
    if (flags & 8) {
      const scale = reader.f16();
      matrix = [scale, 0, 0, scale];
    } else if (flags & 0x40) matrix = [reader.f16(), 0, 0, reader.f16()];
    else if (flags & 0x80) matrix = [reader.f16(), reader.f16(), reader.f16(), reader.f16()];
    // Without this flag the numbers are points to put on each other, which fonts of today do not use.
    if (!(flags & 2) && (x || y)) throw new RangeError("a glyph is put together by points");
    parts.push({ id, x, y, matrix });
    if (parts.length > MOST_PARTS) throw new RangeError("a glyph has too many parts");
    if (!(flags & 0x20)) return { parts, hasInstructions: Boolean(flags & 0x100) };
  }
};

/** One glyph of the table "glyf" of a TrueType file. */
export const readGlyph = (table: Uint8Array): Glyph => {
  if (!table.length) return { contours: [], parts: [] };
  const reader = new Reader(table);
  const number = reader.i16();
  reader.at += 8;
  if (number < 0) return { contours: [], parts: readParts(reader).parts };
  const ends = Array.from({ length: number }, () => reader.u16());
  const total = number ? ends[number - 1] + 1 : 0;
  // Every point has at least a part of a byte, so a broken number shows before room is made for it.
  if (total > table.length * 256) throw new RangeError("a glyph has too many points");
  reader.take(reader.u16());
  const flags: number[] = [];
  while (flags.length < total) {
    const flag = reader.u8();
    flags.push(flag);
    if (flag & 8) for (let n = reader.u8(); n > 0 && flags.length < total; n--) flags.push(flag);
  }
  const along = (short: number, same: number): number[] => {
    let value = 0;
    return flags.map((flag) => (value += flag & short ? (flag & same ? reader.u8() : -reader.u8()) : flag & same ? 0 : reader.i16()));
  };
  const xs = along(2, 16);
  const ys = along(4, 32);
  let start = 0;
  const contours = ends.map((end) => {
    const contour = flags.slice(start, end + 1).map((flag, i): GlyphPoint => ({ x: xs[start + i], y: ys[start + i], isOn: Boolean(flag & 1) }));
    start = end + 1;
    return contour;
  });
  return { contours, parts: [] };
};
