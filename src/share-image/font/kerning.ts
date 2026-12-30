import { Reader } from "./reader.ts";

/** By how many units two glyphs next to each other come closer. */
export type Kerning = (left: number, right: number) => number;

/** The place of a glyph in a list, or -1. */
const coverageOf = (table: Reader, at: number): ((glyph: number) => number) => {
  const reader = table.from(at);
  const [format, count] = [reader.u16(), reader.u16()];
  const places = new Map<number, number>();
  if (format === 1) for (let i = 0; i < count; i++) places.set(reader.u16(), i);
  else for (let i = 0; i < count; i++) {
    const [from, to, first] = [reader.u16(), reader.u16(), reader.u16()];
    for (let glyph = from; glyph <= to; glyph++) places.set(glyph, first + glyph - from);
  }
  return (glyph) => places.get(glyph) ?? -1;
};
const classesOf = (table: Reader, at: number): ((glyph: number) => number) => {
  const reader = table.from(at);
  const classes = new Map<number, number>();
  if (reader.u16() === 1) {
    const first = reader.u16();
    for (let i = 0, count = reader.u16(); i < count; i++) classes.set(first + i, reader.u16());
  } else {
    for (let i = reader.u16(); i > 0; i--) {
      const [from, to, group] = [reader.u16(), reader.u16(), reader.u16()];
      for (let glyph = from; glyph <= to; glyph++) classes.set(glyph, group);
    }
  }
  return (glyph) => classes.get(glyph) ?? 0;
};

const bits = (n: number) => n.toString(2).replaceAll("0", "").length;
/** undefined: this part says nothing about the pair, so the next one is asked. */
const readPairs = (table: Reader, at: number): ((left: number, right: number) => number | undefined) | null => {
  const reader = table.from(at);
  const format = reader.u16();
  const covered = coverageOf(table, at + reader.u16());
  const [first, second] = [reader.u16(), reader.u16()];
  // The step to the right is the third of up to eight numbers.
  if (!(first & 4)) return null;
  const step = bits(first & 3) * 2;
  const size = (bits(first) + bits(second)) * 2;
  if (format === 1) {
    const sets = Array.from({ length: reader.u16() }, () => reader.u16()).map((offset) => {
      const set = table.from(at + offset);
      return new Map(Array.from({ length: set.u16() }, () => {
        const pair = [set.u16(), set.i16At(set.at + step)] as const;
        set.at += size;
        return pair;
      }));
    });
    return (left, right) => sets[covered(left)]?.get(right);
  }
  if (format !== 2) return null;
  const [leftOf, rightOf] = [classesOf(table, at + reader.u16()), classesOf(table, at + reader.u16())];
  const [, width] = [reader.u16(), reader.u16()];
  const start = reader.at;
  return (left, right) => (covered(left) < 0 ? undefined : table.i16At(start + (leftOf(left) * width + rightOf(right)) * size + step));
};

const fromGpos = (gpos: Uint8Array): Kerning | null => {
  const table = new Reader(gpos, 4);
  const [scriptsAt, featuresAt, lookupsAt] = [table.u16(), table.u16(), table.u16()];
  const scripts = table.from(scriptsAt);
  const offsets = new Map(Array.from({ length: scripts.u16() }, () => [scripts.text(4), scripts.u16()]));
  const script = offsets.get("latn") ?? offsets.get("DFLT") ?? [...offsets.values()][0];
  if (script === undefined) return null;
  const language = table.from(scriptsAt + script + table.u16At(scriptsAt + script) + 4);
  const wanted = Array.from({ length: language.u16() }, () => language.u16()).map((i) => featuresAt + 2 + i * 6).filter((at) => table.from(at).text(4) === "kern");
  const lookups = new Set(wanted.flatMap((at) => {
    const feature = table.from(featuresAt + table.u16At(at + 4) + 2);
    return Array.from({ length: feature.u16() }, () => feature.u16());
  }));
  const groups = [...lookups].map((i) => {
    const at = lookupsAt + table.u16At(lookupsAt + 2 + i * 2);
    const lookup = table.from(at);
    const kind = lookup.u16();
    lookup.u16();
    return Array.from({ length: lookup.u16() }, () => lookup.u16()).flatMap((offset) => {
      const from = at + offset;
      // Type 9 only says where the real one is, because it is far away.
      if (kind === 9 && table.u16At(from + 2) === 2) return readPairs(table, from + table.u32At(from + 4)) ?? [];
      return kind === 2 ? readPairs(table, from) ?? [] : [];
    });
  });
  if (!groups.some((group) => group.length)) return null;
  return (left, right) => {
    let sum = 0;
    for (const group of groups) {
      for (const pairs of group) {
        const by = pairs(left, right);
        if (by === undefined) continue;
        sum += by;
        break;
      }
    }
    return sum;
  };
};

/** The older table, with one list of pairs. */
const fromKern = (kern: Uint8Array): Kerning | null => {
  const reader = new Reader(kern);
  if (reader.u16() !== 0 || !reader.u16()) return null;
  reader.at += 4;
  if ((reader.u16() & 0xff01) !== 1) return null;
  const count = reader.u16();
  reader.at += 6;
  const pairs = new Map(Array.from({ length: count }, () => [reader.u32(), reader.i16()]));
  return (left, right) => pairs.get(left * 65536 + right) ?? 0;
};

export const readKerning = (gpos: Uint8Array | undefined, kern: Uint8Array | undefined): Kerning => (gpos && fromGpos(gpos)) ?? (kern && fromKern(kern)) ?? (() => 0);
