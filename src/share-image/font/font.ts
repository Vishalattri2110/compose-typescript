import { CannotDraw } from "../cannot-draw.ts";
import { createGlyphVariation, positionOn, readAxes } from "./variations.ts";
import { readFontTables } from "./font-tables.ts";
import { readGlyph, readParts, type Contour, type Glyph } from "./glyphs.ts";
import { readKerning, type Kerning } from "./kerning.ts";
import { Reader } from "./reader.ts";
import { readPackedGlyphs } from "./woff2-glyphs.ts";

export interface Font {
  /** All numbers below are in units of the font, and y goes up. */
  unitsPerEm: number;
  ascent: number;
  descent: number;
  lineGap: number;
  /** Middle and thickness of a line below the text, and of one through it. */
  underline: { at: number; thickness: number };
  strike: { at: number; thickness: number };
  xHeight: number;
  glyphOf(code: number): number;
  widthOf(glyph: number): number;
  outlineOf(glyph: number): Contour[];
  kerning: Kerning;
}
export interface FontFace {
  weights: readonly [from: number, to: number];
  isItalic: boolean;
  at(weight: number, size: number): Font;
}

const MOST_DEPTH = 6;

const readCmap = (cmap: Uint8Array): ((code: number) => number) => {
  const table = new Reader(cmap, 2);
  const offsets = Array.from({ length: table.u16() }, () => (table.u32(), table.u32()));
  const byFormat = (format: number) => offsets.find((offset) => table.u16At(offset) === format);
  const long = byFormat(12);
  if (long !== undefined) {
    const reader = table.from(long + 12);
    const groups = Array.from({ length: Math.min(reader.u32(), cmap.length / 12) }, () => [reader.u32(), reader.u32(), reader.u32()]);
    return (code) => {
      const group = groups.find(([from, to]) => from <= code && code <= to);
      return group ? group[2] + code - group[0] : 0;
    };
  }
  const segments = byFormat(4);
  if (segments === undefined) throw new Error("its list of letters is of an unknown kind");
  const length = table.u16At(segments + 6);
  return (code) => {
    for (let i = 0; i < length; i += 2) {
      const end = segments + 14 + i;
      if (table.u16At(end) < code) continue;
      const [start, delta, range] = [1, 2, 3].map((n) => end + 2 + length * n - 0);
      const first = table.u16At(start);
      if (first > code) return 0;
      const offset = table.u16At(range);
      const glyph = offset ? table.u16At(range + offset + (code - first) * 2) : code;
      return glyph && (glyph + table.u16At(delta)) & 0xffff;
    }
    return 0;
  };
};

const cached = <T>(make: (id: number) => T): ((id: number) => T) => {
  const known = new Map<number, T>();
  return (id) => {
    if (!known.has(id)) known.set(id, make(id));
    return known.get(id)!;
  };
};

const open = (file: Uint8Array): FontFace => {
  const { tables, isPacked } = readFontTables(file);
  const need = (name: string): Uint8Array => {
    const table = tables.get(name);
    if (!table) throw new Error(name === "glyf" && tables.has("CFF ") ? "its outlines are of the kind of PostScript (OTF). Use the TTF or WOFF2 with TrueType outlines" : `it has no table "${name}"`);
    return table;
  };
  const [glyf, head, hhea, hmtx] = [need("glyf"), new Reader(need("head")), new Reader(need("hhea")), new Reader(need("hmtx"))];
  const os2 = tables.has("OS/2") ? new Reader(tables.get("OS/2")!) : null;
  const post = tables.has("post") ? new Reader(tables.get("post")!) : null;
  const unitsPerEm = head.u16At(18);
  if (unitsPerEm < 16 || unitsPerEm > 16384) throw new Error("its size is not possible");
  const count = new Reader(need("maxp")).u16At(4);
  const wide = hhea.u16At(34);

  let packed: Glyph[] | undefined;
  const loca = isPacked.glyf ? null : new Reader(need("loca"));
  const offsetOf = (i: number) => (head.u16At(50) ? loca!.u32At(i * 4) : loca!.u16At(i * 2) * 2);
  const plainGlyph = cached((id): Glyph => {
    if (id >= count) return { contours: [], parts: [] };
    if (isPacked.glyf) return (packed ??= readPackedGlyphs(glyf, readParts))[id];
    return readGlyph(new Reader(glyf, offsetOf(id)).take(offsetOf(id + 1) - offsetOf(id)));
  });
  const plainWidth = (id: number) => hmtx.u16At(isPacked.hmtx ? 1 + Math.min(id, wide - 1) * 2 : Math.min(id, wide - 1) * 4);

  const axes = readAxes(tables.get("fvar"));
  const weightAxis = axes.find(({ tag }) => tag === "wght");
  const weight = os2 ? os2.u16At(4) : 400;
  const flags = os2 ? os2.u16At(62) : 0;
  // A font can ask for the other set of numbers, and then every browser uses those.
  const [ascent, descent, lineGap] = flags & 128 ? [68, 70, 72].map((at) => os2!.i16At(at)) : [4, 6, 8].map((at) => hhea.i16At(at));
  const glyphOf = cached(readCmap(need("cmap")));
  const kerning = readKerning(tables.get("GPOS"), tables.get("kern"));
  const gvar = tables.get("gvar");

  const make = (position: number[]): Font => {
    const isMoved = position.some(Boolean);
    if (isMoved && !gvar) throw new Error("it is variable, but does not say how its glyphs change");
    const vary = isMoved ? createGlyphVariation(gvar!, position) : null;
    /** The glyph at this position, and by how much it is wider. */
    const varied = cached((id): { glyph: Glyph; wider: number } => {
      const glyph = plainGlyph(id);
      if (!vary) return { glyph, wider: 0 };
      const points = glyph.parts.length ? glyph.parts : glyph.contours.flat();
      const xs = [...points.map(({ x }) => x), 0, plainWidth(id), 0, 0];
      const ys = [...points.map(({ y }) => y), 0, 0, 0, 0];
      const wider = vary(id, xs, ys, glyph.parts.length ? [] : glyph.contours);
      // The left side is where the glyph begins, and moves too.
      const left = xs[points.length];
      let i = 0;
      return {
        wider, glyph: {
          contours: glyph.contours.map((contour) => contour.map(({ isOn }) => ({ x: xs[i] - left, y: ys[i++], isOn }))),
          parts: glyph.parts.map((part, n) => ({ ...part, x: xs[n], y: ys[n] })),
        },
      };
    });
    const outline = (id: number, depth: number): Contour[] => {
      const { contours, parts } = varied(id).glyph;
      if (!parts.length) return contours;
      if (depth > MOST_DEPTH) throw new RangeError("a glyph contains itself");
      return parts.flatMap(({ id: inner, x, y, matrix: [a, b, c, d] }) =>
        outline(inner, depth + 1).map((contour) => contour.map((p) => ({ x: p.x * a + p.y * c + x, y: p.x * b + p.y * d + y, isOn: p.isOn }))));
    };
    return {
      unitsPerEm, ascent, descent: -descent, lineGap, glyphOf, kerning,
      underline: post ? { at: post.i16At(8), thickness: post.i16At(10) || unitsPerEm / 20 } : { at: -unitsPerEm / 10, thickness: unitsPerEm / 20 },
      strike: os2 ? { at: os2.i16At(28), thickness: os2.i16At(26) || unitsPerEm / 20 } : { at: unitsPerEm / 4, thickness: unitsPerEm / 20 },
      xHeight: os2 && os2.length > 88 ? os2.i16At(86) : unitsPerEm / 2,
      widthOf: cached((id) => plainWidth(id) + varied(id).wider),
      outlineOf: cached((id) => outline(id, 0)),
    };
  };
  const made = new Map<string, Font>();
  return {
    weights: weightAxis ? [weightAxis.min, weightAxis.max] : [weight, weight], isItalic: Boolean(flags & 1),
    at: (wanted, size) => {
      const position = positionOn(axes, tables.get("avar"), { wght: wanted, opsz: size });
      const key = position.join();
      if (!made.has(key)) made.set(key, make(position));
      return made.get(key)!;
    },
  };
};

/** Fonts are files of the project, but a broken one has to end with an error that names it, and not with a strange picture. */
export const readFont = (file: Uint8Array, name: string): FontFace => {
  const guarded = <A extends unknown[], T>(work: (...args: A) => T) => (...args: A): T => {
    try {
      return work(...args);
    } catch (cause) {
      const why = cause instanceof RangeError ? `it is broken: ${cause.message}` : cause instanceof Error ? cause.message : String(cause);
      throw new CannotDraw(`the font "${name}" cannot be read, because ${why}.`);
    }
  };
  const face = guarded(open)(file);
  // The same object for the same font, because letters next to each other are only kerned when they share it.
  const known = new Map<Font, Font>();
  return {
    ...face, at: guarded((weight, size) => {
      const font = face.at(weight, size);
      if (!known.has(font)) known.set(font, { ...font, widthOf: guarded(font.widthOf), outlineOf: guarded(font.outlineOf), kerning: guarded(font.kerning), glyphOf: guarded(font.glyphOf) });
      return known.get(font)!;
    }),
  };
};
