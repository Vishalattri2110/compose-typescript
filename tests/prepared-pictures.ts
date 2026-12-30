import { readFileSync } from "node:fs";
import { join } from "node:path";
import { deflateSync } from "node:zlib";

/** Files that somebody made to hang, crash, or fill a server. None of them may be believed, and none may take anything else with it. */

type Bytes = Uint8Array;
const fixture = (name: string): Bytes => new Uint8Array(readFileSync(join(import.meta.dirname, "image-fixtures", name)));
const joined = (...parts: (Bytes | number[] | string)[]): Bytes => new Uint8Array(Buffer.concat(parts.map((part) => (typeof part === "string" ? Buffer.from(part, "latin1") : Uint8Array.from(part)))));
const big32 = (v: number) => [v >>> 24, (v >> 16) & 255, (v >> 8) & 255, v & 255];
const big16 = (v: number) => [v >> 8, v & 255];
const little32 = (v: number) => big32(v).reverse();
const little24 = (v: number) => little32(v).slice(0, 3);
const changed = (bytes: Bytes, at: number, values: number[]): Bytes => {
  const out = Uint8Array.from(bytes);
  out.set(values, at);
  return out;
};
const cut = (bytes: Bytes, share: number): Bytes => bytes.slice(0, Math.floor(bytes.length * share));
const find = (bytes: Bytes, ...values: number[]): number => {
  const at = Buffer.from(bytes).indexOf(Buffer.from(values));
  if (at < 0) throw new Error("not found");
  return at;
};

const PNG = [137, 80, 78, 71, 13, 10, 26, 10];
const chunk = (name: string, data: Bytes | number[]): Bytes => joined(big32(data.length), name, data, [0, 0, 0, 0]);
const pngHead = (width: number, height: number, depth = 8, kind = 6, interlaced = 0) => chunk("IHDR", [...big32(width), ...big32(height), depth, kind, 0, 0, interlaced]);
const png = (...chunks: Bytes[]): Bytes => joined(PNG, ...chunks, chunk("IEND", []));
const packed = (bytes: Bytes | number) => chunk("IDAT", deflateSync(typeof bytes === "number" ? new Uint8Array(bytes) : bytes));

const part = (name: string, data: Bytes): Bytes => joined(name, little32(data.length), data, data.length % 2 ? [0] : []);
const webp = (...parts: Bytes[]): Bytes => {
  const body = joined("WEBP", ...parts);
  return joined("RIFF", little32(body.length), body);
};
const extended = (flags: number, width: number, height: number): Bytes => part("VP8X", Uint8Array.from([flags, 0, 0, 0, ...little24(width - 1), ...little24(height - 1)]));
const partOf = (file: Bytes, name: string): Bytes => {
  const at = Buffer.from(file).indexOf(name, 12, "latin1");
  return file.slice(at + 8, at + 8 + Buffer.from(file).readUInt32LE(at + 4));
};

/** Bits from the lowest to the highest, as lossless WebP has them. */
class Bits {
  private readonly bytes: number[] = [];
  private used = 0;
  put(value: number, count: number): this {
    for (let i = 0; i < count; i++, this.used++) {
      if (this.used % 8 === 0) this.bytes.push(0);
      this.bytes[this.bytes.length - 1] |= ((value >> i) & 1) << (this.used % 8);
    }
    return this;
  }
  done = (more = 200): Bytes => Uint8Array.from([...this.bytes, ...new Array(more).fill(0x5a)]);
}
/** The order in which the lengths of the codes for lengths come. */
const ORDER = [17, 18, 0, 1, 2, 3, 4, 5, 16, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];
/** A table of code lengths, one for each symbol, written with codes of five bits for the lengths 0 to 15, which is a full set together with others. */
const putLengths = (bits: Bits, lengths: number[]): void => {
  // Sixteen codes of four bits use up everything there is.
  bits.put(0, 1).put(ORDER.length - 4, 4);
  for (const symbol of ORDER) bits.put(symbol < 16 ? 4 : 0, 3);
  bits.put(0, 1);
  for (const length of lengths) for (let i = 3; i >= 0; i--) bits.put((length >> i) & 1, 1);
};
const GREEN = 256 + 24;
const lossless = (tables: number[][], { width = 40, height = 40, cacheBits = 0 } = {}): Bytes => {
  const bits = new Bits().put(0x2f, 8).put(width - 1, 14).put(height - 1, 14).put(1, 1).put(0, 3).put(0, 1);
  bits.put(cacheBits ? 1 : 0, 1);
  if (cacheBits) bits.put(cacheBits, 4);
  bits.put(0, 1);
  for (const table of tables) putLengths(bits, table);
  return webp(part("VP8L", bits.done()));
};
const filled = (size: number, length: number, count = size): number[] => Array.from({ length: size }, (_, i) => (i < count ? length : 0));
/** Lengths 1, 2, 3, … and the rest as long as possible: a long tail needs the most room in the tables of a reader. */
const tail = (size: number, longest: number): number[] => {
  const lengths = new Array(size).fill(0);
  let [at, left] = [0, 1 << longest];
  for (let length = 1; length < longest && at < size; length++) {
    if (left - (1 << (longest - length)) < size - at - 1) continue;
    lengths[at++] = length;
    left -= 1 << (longest - length);
  }
  while (at < size && left-- > 0) lengths[at++] = longest;
  return lengths;
};
const FULL = filled(256, 8);
const CODES = 40;

const jpegParts = () => {
  const photo = fixture("scene.jpg");
  const steps = fixture("scene-progressive.jpg");
  const frame = photo.findIndex((v, i) => v === 0xff && photo[i + 1] >= 0xc0 && photo[i + 1] <= 0xc2);
  const frameOfSteps = find(steps, 0xff, 0xc2);
  return { photo, steps, frame, frameOfSteps };
};

/** The last step of a progressive photo over and over again. Each one is a few bytes, and goes over every pixel. */
const endless = (steps: Bytes, times: number): Bytes => {
  const last = Buffer.from(steps).lastIndexOf(Buffer.from([0xff, 0xda]));
  const [head, scan] = [steps.slice(0, last), steps.slice(last, steps.length - 2)];
  return joined(head, ...Array.from({ length: times }, () => scan), [0xff, 0xd9]);
};

export interface Prepared { name: string; bytes: Bytes }
export const preparedPictures = (): Prepared[] => {
  const { photo, steps, frame, frameOfSteps } = jpegParts();
  const drawing = fixture("scene.png");
  const [alpha, plain] = [fixture("alpha.webp"), fixture("lossless.webp")];
  const [alphaPart, colors] = [partOf(alpha, "ALPH"), partOf(alpha, "VP8 ")];
  const scan = find(photo, 0xff, 0xda);
  const huffman = find(photo, 0xff, 0xc4);
  const table = find(photo, 0xff, 0xdb);

  const files: Record<string, Bytes> = {
    // No pictures at all.
    "nothing": new Uint8Array(0),
    "one byte": Uint8Array.of(0xff),
    "a web page": joined("<!doctype html><script>alert(1)</script>"),
    "an SVG with a script": joined('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>'),
    "a moving GIF": joined("GIF89a", [10, 0, 10, 0, 0, 0, 0], "\x21\xff\x0bNETSCAPE2.0\x03\x01\x00\x00\x00"),
    "an AVIF": joined([0, 0, 0, 28], "ftypavif", [0, 0, 0, 0], "avifmif1miaf"),
    "a HEIC": joined([0, 0, 0, 24], "ftypheic", [0, 0, 0, 0], "mif1heic"),

    // PNG
    "PNG: only its first bytes": Uint8Array.from(PNG),
    "PNG: far larger than its data": png(pngHead(6000, 6000), packed(4 * 50 * 50)),
    "PNG: larger than allowed": png(pngHead(16_000, 16_000), packed(100)),
    "PNG: four billion wide": png(pngHead(0xffffffff, 0xffffffff), packed(100)),
    "PNG: without a size": png(pngHead(0, 0), packed(100)),
    "PNG: unpacks to 200 MB": png(pngHead(10, 10), packed(200_000_000)),
    "PNG: a color profile that unpacks to 100 MB": png(pngHead(10, 10), chunk("iCCP", joined("x\0\0", deflateSync(new Uint8Array(100_000_000)))), packed(410)),
    "PNG: nothing to unpack": png(pngHead(10, 10)),
    "PNG: rubbish to unpack": png(pngHead(10, 10), chunk("IDAT", new Uint8Array(500).fill(0x78))),
    "PNG: ten thousand empty parts": png(pngHead(10, 10), ...Array.from({ length: 10_000 }, () => chunk("IDAT", []))),
    "PNG: a part of four billion bytes": joined(PNG, pngHead(10, 10), [0xff, 0xff, 0xff, 0xff], "IDAT", new Uint8Array(50)),
    "PNG: a filter that does not exist": png(pngHead(10, 10), packed(new Uint8Array(410).fill(9))),
    "PNG: a kind that does not exist": png(pngHead(10, 10, 3, 5), packed(410)),
    "PNG: a palette that is missing": png(pngHead(10, 10, 8, 3), packed(110)),
    "PNG: a color outside of its palette": png(pngHead(2, 1, 8, 3), chunk("PLTE", [1, 2, 3]), packed(Uint8Array.of(0, 0, 200))),
    "PNG: interlaced and cut": png(pngHead(500, 500, 8, 6, 1), packed(3000)),
    "PNG: interlaced in an unknown way": png(pngHead(10, 10, 8, 6, 7), packed(410)),
    "PNG: moves": png(pngHead(10, 10), chunk("acTL", [0, 0, 255, 255, 0, 0, 0, 0]), packed(410)),
    "PNG: half of it": cut(drawing, 0.5),
    "PNG: without its end": cut(drawing, 0.95),

    // JPEG
    "JPEG: only its first bytes": Uint8Array.of(0xff, 0xd8, 0xff),
    "JPEG: far larger than its data": changed(photo, frame + 5, [...big16(6000), ...big16(6000)]),
    "JPEG: larger than allowed": changed(photo, frame + 5, [...big16(65_000), ...big16(65_000)]),
    "JPEG: without a size": changed(photo, frame + 5, [0, 0, 0, 0]),
    "JPEG: in steps, far larger than its data": changed(steps, frameOfSteps + 5, [...big16(6000), ...big16(6000)]),
    "JPEG: 3000 steps": endless(steps, 3000),
    "JPEG: 3000 steps over 36 million pixels": changed(endless(steps, 3000), frameOfSteps + 5, [...big16(6000), ...big16(6000)]),
    "JPEG: without a picture": joined(photo.slice(0, scan), [0xff, 0xd9]),
    "JPEG: without its codes": joined(photo.slice(0, huffman), photo.slice(scan)),
    "JPEG: codes that are not possible": changed(photo, huffman + 5, new Array(16).fill(255)),
    "JPEG: too many codes of one length": changed(photo, huffman + 5, [3, 3, 3, 3]),
    "JPEG: without a table": joined(photo.slice(0, table), photo.slice(frame)),
    "JPEG: colors packed in no way": changed(photo, frame + 11, [0]),
    "JPEG: colors packed far too large": changed(photo, frame + 11, [0xff]),
    "JPEG: for printing": changed(photo, frame + 9, [4]),
    "JPEG: arithmetic": changed(photo, frame + 1, [0xc9]),
    "JPEG: a part that is longer than the file": changed(photo, table + 2, [0xff, 0xff]),
    "JPEG: metadata that points to itself": joined([0xff, 0xd8, 0xff, 0xe1, 0, 30], "Exif\0\0II*\0", [0, 0, 0, 0xf0, 0xff, 0xff, 1, 2, 3, 4, 5, 6, 7, 8], photo.slice(2, 100)),
    "JPEG: only 0xff": joined(photo.slice(0, 100), new Uint8Array(100_000).fill(0xff)),
    "JPEG: a third of it": cut(photo, 0.33),
    "JPEG: in steps, half of it": cut(steps, 0.5),

    // WebP
    "WebP: only its first bytes": joined("RIFF", little32(4), "WEBP"),
    "WebP: moves": fixture("moving.webp"),
    "WebP: moves, without its pictures": webp(extended(2, 10, 10), part("ANIM", new Uint8Array(6)), part("ANMF", new Uint8Array(100))),
    "WebP: says it is larger than what is in it": webp(extended(0x10, 5000, 5000), part("ALPH", alphaPart), part("VP8 ", colors)),
    "WebP: 268 million pixels": webp(extended(0, 16_383, 16_383), part("VP8 ", colors)),
    "WebP: a part of four billion bytes": changed(alpha, 34, [0xff, 0xff, 0xff, 0xff]),
    "WebP: a third of it": cut(alpha, 0.33),
    "WebP: without its end": cut(alpha, 0.9),
    "WebP: without colors": webp(extended(0x10, 60, 40), part("ALPH", alphaPart)),
    "WebP: colors that end at once": webp(part("VP8 ", colors.slice(0, 30))),
    "WebP: its first part longer than the file": webp(part("VP8 ", changed(colors, 0, [colors[0] | 0xe0, 0xff, 0xff]))),

    // Transparency has a part of its own: one byte that says how it is packed, and then lossless WebP without a head.
    "WebP: transparency that is empty": webp(extended(0x10, 60, 40), part("ALPH", new Uint8Array(0)), part("VP8 ", colors)),
    "WebP: transparency that is cut": webp(extended(0x10, 60, 40), part("ALPH", alphaPart.slice(0, 6)), part("VP8 ", colors)),
    "WebP: transparency packed in an unknown way": webp(extended(0x10, 60, 40), part("ALPH", changed(alphaPart, 0, [0xff])), part("VP8 ", colors)),
    "WebP: transparency that is not packed, and too short": webp(extended(0x10, 60, 40), part("ALPH", new Uint8Array(20)), part("VP8 ", colors)),
    "WebP: transparency full of rubbish": webp(extended(0x10, 60, 40), part("ALPH", joined([alphaPart[0]], new Uint8Array(3000).fill(0xa5))), part("VP8 ", colors)),
    "WebP: transparency with codes that do not fit": webp(extended(0x10, 60, 40), part("ALPH", joined([1], partOf(lossless([tail(GREEN, 15), FULL, FULL, FULL, filled(CODES, 15)], { width: 60 }), "VP8L").slice(5))), part("VP8 ", colors)),

    // The tables of lossless WebP, which a reader makes room for before it knows them.
    "WebP: codes with more entries than there is room for": lossless([filled(GREEN, 1), FULL, FULL, FULL, filled(CODES, 1)]),
    "WebP: codes that leave gaps": lossless([filled(GREEN, 15), FULL, FULL, FULL, filled(CODES, 15)]),
    "WebP: the longest codes in every table": lossless([tail(GREEN, 15), tail(256, 15), tail(256, 15), tail(256, 15), tail(CODES, 15)]),
    "WebP: the longest codes, and gaps in the last table": lossless([tail(GREEN, 15), tail(256, 15), tail(256, 15), tail(256, 15), [...filled(4, 9), ...filled(36, 15, 30)]]),
    "WebP: the longest codes with the largest cache": lossless([tail(GREEN + 2048, 15), tail(256, 15), tail(256, 15), tail(256, 15), filled(CODES, 15, 39)], { cacheBits: 11 }),
    "WebP: a cache that is too large": lossless([tail(GREEN, 15), FULL, FULL, FULL, filled(CODES, 5, 32)], { cacheBits: 15 }),
    "WebP: no codes at all": lossless([filled(GREEN, 0), filled(256, 0), filled(256, 0), filled(256, 0), filled(CODES, 0)]),
    "WebP: lossless, far larger than its data": webp(part("VP8L", changed(partOf(plain, "VP8L"), 1, [0xff, 0x97, 0xff, 0x15]))),
    "WebP: lossless, half of it": cut(plain, 0.5),
    "WebP: lossless, with rubbish in its tables": webp(part("VP8L", changed(partOf(plain, "VP8L"), 6, new Array(24).fill(0xb6)))),
  };
  return Object.entries(files).map(([name, bytes]) => ({ name, bytes }));
};
