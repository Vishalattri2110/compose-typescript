import { brotliCompressSync } from "node:zlib";

const u16 = (...values: number[]) => Buffer.concat(values.map((v) => { const b = Buffer.alloc(2); b.writeUInt16BE(v & 0xffff); return b; }));
const u32 = (...values: number[]) => Buffer.concat(values.map((v) => { const b = Buffer.alloc(4); b.writeUInt32BE(v >>> 0); return b; }));
const f16 = (...values: number[]) => u16(...values.map((v) => Math.round(v * 16384)));
const bytes = (...values: number[]) => Buffer.from(values);

const [FIRST, LAST] = [32, 126];
/** One for what is missing, the ASCII letters, and three dots. */
const GLYPHS = LAST - FIRST + 3;
const glyphOf = (letter: string) => letter.charCodeAt(0) - FIRST + 1;

/** A square from the baseline up, 250 wide and 500 high of 1000. The space is empty. */
const square = Buffer.concat([u16(1, 0, 0, 250, 500), u16(3), u16(0), bytes(1, 1, 1, 1), u16(0, 250, 0, -250), u16(0, 0, 500, 0)]);

export interface DrawnFont {
  /** From 100 to 900. At 900 the squares are twice as wide. */
  isVariable?: boolean;
}

const tablesOf = ({ isVariable }: DrawnFont): Record<string, Buffer> => {
  const shapes = Array.from({ length: GLYPHS }, (_, id) => (id === 1 ? Buffer.alloc(0) : square));
  let at = 0;
  const loca = Buffer.concat([u32(0), ...shapes.map((shape) => u32((at += shape.length)))]);
  const head = Buffer.alloc(54);
  head.writeUInt16BE(1000, 18);
  head.writeInt16BE(1, 50);
  const hhea = Buffer.alloc(36);
  [[800, 4], [-200, 6], [0, 8], [GLYPHS, 34]].forEach(([v, where]) => hhea.writeInt16BE(v, where));
  const os2 = Buffer.alloc(96);
  os2.writeUInt16BE(400, 4);
  os2.writeUInt16BE(64, 62);
  const segments = Buffer.concat([u16(4, 0, 0, 6, 0, 0, 0), u16(LAST, 0x2026, 0xffff), u16(0), u16(FIRST, 0x2026, 0xffff), u16(1 - FIRST, GLYPHS - 1 - 0x2026, 1), u16(0, 0, 0)]);
  const pairs = Buffer.concat([u16(1), u16(12), u16(4, 0), u16(1), u16(18), u16(1, 1), u16(glyphOf("A")), u16(1), u16(glyphOf("V")), u16(-200)]);
  const lookups = Buffer.concat([u16(1, 4), u16(2, 0, 1, 8), pairs]);
  const scripts = Buffer.concat([u16(1), Buffer.from("DFLT"), u16(8), u16(4, 0), u16(0, 0xffff, 1, 0)]);
  const features = Buffer.concat([u16(1), Buffer.from("kern"), u16(8), u16(0, 1, 0)]);
  const tables: Record<string, Buffer> = {
    cmap: Buffer.concat([u16(0, 1, 3, 1), u32(12), segments]), head, hhea, hmtx: Buffer.concat(Array.from({ length: GLYPHS }, () => u16(500, 0))), maxp: Buffer.concat([u32(0x10000), u16(GLYPHS), Buffer.alloc(26)]),
    "OS/2": os2, glyf: Buffer.concat(shapes), loca, GPOS: Buffer.concat([u32(0x10000), u16(10, 10 + scripts.length, 10 + scripts.length + features.length), scripts, features, lookups]),
  };
  if (!isVariable) return tables;
  // The two points on the right move, and the others are not named, so they have to stay.
  const data = bytes(4, 3, 0, 1, 1, 3, 0x40 | 3, ...u16(0, 250, 250, 0), 0x80 | 3);
  const change = Buffer.concat([u16(1, 10), u16(data.length, 0xa000), f16(1), data]);
  const padded = Buffer.concat([change, Buffer.alloc(change.length % 2)]);
  let end = 0;
  const offsets = Array.from({ length: GLYPHS + 1 }, (_, id) => { const now = end; if (id !== 1 && id < GLYPHS) end += padded.length; return now / 2; });
  const start = 20 + offsets.length * 2;
  return {
    ...tables, fvar: Buffer.concat([u16(1, 0, 16, 2, 1, 20, 0, 0), Buffer.from("wght"), u32(100 * 65536, 400 * 65536, 900 * 65536), u16(0, 0)]),
    gvar: Buffer.concat([u16(1, 0, 1, 0), u32(start), u16(GLYPHS, 0), u32(start), u16(...offsets), ...offsets.slice(1).flatMap((offset, id) => (offset > offsets[id] ? [padded] : []))]),
  };
};

/** A TrueType font with real outlines, kerning between A and V, and weights if wanted. */
export const drawnFont = (font: DrawnFont = {}): Uint8Array => {
  const all = Object.entries(tablesOf(font));
  let at = 12 + all.length * 16;
  const directory = all.map(([name, data]) => {
    const entry = Buffer.concat([Buffer.from(name), u32(0, at, data.length)]);
    at += data.length;
    return entry;
  });
  return new Uint8Array(Buffer.concat([u32(0x10000), u16(all.length, 0, 0, 0), ...directory, ...all.map(([, data]) => data)]));
};

const varied = (n: number) => { const out = [n & 127]; for (let rest = n >> 7; rest; rest >>= 7) out.unshift((rest & 127) | 128); return Buffer.from(out); };

/** The same as WOFF2, with its outlines taken apart the way the format wants. */
export const packedFont = (font: DrawnFont = {}): Uint8Array => {
  const tables = tablesOf(font);
  const drawn = Array.from({ length: GLYPHS }, (_, id) => id !== 1);
  const count = drawn.filter(Boolean).length;
  // The steps between the four points: none, right, up, and left. The last number is for instructions, of which there are none.
  const flags = [0, 11, 3, 10];
  const more = bytes(0, 250, 500 - 256, 250, 0);
  const streams = [
    Buffer.concat(drawn.map((has) => u16(has ? 1 : 0))), Buffer.concat(Array.from({ length: count }, () => bytes(4))), Buffer.concat(Array.from({ length: count }, () => bytes(...flags))),
    Buffer.concat(Array.from({ length: count }, () => more)), Buffer.alloc(0), Buffer.alloc(((GLYPHS + 31) >> 5) << 2), Buffer.alloc(0),
  ];
  const glyf = Buffer.concat([u32(0), u16(GLYPHS, 1), u32(...streams.map((stream) => stream.length)), ...streams]);
  const hmtx = Buffer.concat([bytes(3), ...Array.from({ length: GLYPHS }, () => u16(500))]);
  const entries = Object.entries(tables).map(([name, data]) => {
    const own = name === "glyf" ? glyf : name === "loca" ? Buffer.alloc(0) : name === "hmtx" ? hmtx : data;
    const isChanged = own !== data;
    // Version 3 leaves "glyf" and "loca" alone, and version 0 the others.
    return { own, entry: Buffer.concat([bytes(63 | (isChanged && name === "hmtx" ? 64 : 0)), Buffer.from(name), varied(data.length), ...(isChanged ? [varied(own.length)] : [])]) };
  });
  const packed = brotliCompressSync(Buffer.concat(entries.map(({ own }) => own)));
  return new Uint8Array(Buffer.concat([Buffer.from("wOF2"), u32(0x10000, 0), u16(entries.length, 0), u32(0, packed.length), Buffer.alloc(24), ...entries.map(({ entry }) => entry), packed]));
};
