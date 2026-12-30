import { brotliDecompressSync, inflateSync } from "node:zlib";
import { Reader } from "./reader.ts";

/** Tables that WOFF2 names by number, in this order. */
const KNOWN = ("cmap head hhea hmtx maxp name OS/2 post cvt  fpgm glyf loca prep CFF  VORG EBDT EBLC gasp hdmx kern LTSH PCLT VDMX vhea vmtx " +
  "BASE GDEF GPOS GSUB EBSC JSTF MATH CBDT CBLC COLR CPAL SVG  sbix acnt avar bdat bloc bsln cvar fdsc feat fmtx fvar gvar hsty just lcar mort morx opbd prop trak Zapf Silf Glat Gloc Feat Sill")
  .match(/.{4}(?: |$)/g)!.map((name) => name.slice(0, 4));
/** The largest fonts, with every Chinese character, have about half of this. */
const MOST_BYTES = 60_000_000;

export interface FontTables {
  tables: ReadonlyMap<string, Uint8Array>;
  /** Whether "glyf" and "hmtx" are in the shape that WOFF2 gives them. */
  isPacked: { glyf: boolean; hmtx: boolean };
}
const PLAIN = { glyf: false, hmtx: false };

const ofSfnt = (file: Uint8Array): FontTables => {
  const reader = new Reader(file, 4);
  const count = reader.u16();
  reader.at = 12;
  return {
    isPacked: PLAIN, tables: new Map(Array.from({ length: count }, () => {
      const name = reader.text(4);
      reader.u32();
      const [start, size] = [reader.u32(), reader.u32()];
      return [name, reader.from(start).take(size)] as const;
    })),
  };
};

const ofWoff = (file: Uint8Array): FontTables => {
  const reader = new Reader(file, 12);
  const count = reader.u16();
  reader.at = 44;
  return {
    isPacked: PLAIN, tables: new Map(Array.from({ length: count }, () => {
      const name = reader.text(4);
      const [start, packed, size] = [reader.u32(), reader.u32(), reader.u32()];
      reader.u32();
      const data = reader.from(start).take(packed);
      return [name, packed < size ? inflateSync(data, { maxOutputLength: Math.min(size, MOST_BYTES) }) : data] as const;
    })),
  };
};

const ofWoff2 = (file: Uint8Array): FontTables => {
  const reader = new Reader(file, 12);
  const count = reader.u16();
  reader.at = 20;
  const packedSize = reader.u32();
  reader.at = 48;
  const directory = Array.from({ length: count }, () => {
    const flags = reader.u8();
    const name = (flags & 63) === 63 ? reader.text(4) : KNOWN[flags & 63];
    const size = reader.base128();
    // For these two, version 3 means that the table is as it was. For all others that is version 0.
    const isChanged = name === "glyf" || name === "loca" ? flags >> 6 !== 3 : flags >> 6 !== 0;
    return { name, isChanged, size: isChanged ? reader.base128() : size };
  });
  const data = new Reader(brotliDecompressSync(reader.take(packedSize), { maxOutputLength: MOST_BYTES }));
  return {
    tables: new Map(directory.map(({ name, size }) => [name, data.take(size)])),
    isPacked: { glyf: directory.some((t) => t.name === "glyf" && t.isChanged), hmtx: directory.some((t) => t.name === "hmtx" && t.isChanged) },
  };
};

export const readFontTables = (file: Uint8Array): FontTables => {
  const kind = String.fromCharCode(...file.subarray(0, 4));
  if (kind === "wOF2") {
    if (String.fromCharCode(...file.subarray(4, 8)) === "ttcf") throw new Error("it holds several fonts");
    return ofWoff2(file);
  }
  if (kind === "wOFF") return ofWoff(file);
  if (kind === "OTTO" || kind === "true" || kind === "\0\x01\0\0") return ofSfnt(file);
  throw new Error(kind === "ttcf" ? "it holds several fonts" : "it is not a woff2, woff, or ttf file");
};
