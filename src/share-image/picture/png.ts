import { checkSize, type Pixels } from "./pixels.ts";

/** Reads and writes PNG without packing and unpacking, which every place has its own way for. So it needs neither Node nor a browser. */

const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
/** Start and step of the seven passes of an interlaced picture. */
const PASSES = [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]];

export interface OpenedPng {
  width: number;
  height: number;
  /** What has to be unpacked, in this order. */
  packed: Uint8Array[];
  /** How much that is. More than that is never needed, whatever a file holds. */
  size: number;
  /** From the unpacked lines to pixels. */
  finish(lines: Uint8Array): Pixels;
  /** The packed color profile. */
  profile: Uint8Array | null;
  /** For a file that says how bright its numbers are meant, and has no profile. */
  gamma: number | null;
  isMoving: boolean;
}

const guess = (left: number, up: number, corner: number): number => {
  const a = Math.abs(up - corner);
  const b = Math.abs(left - corner);
  const c = Math.abs(left + up - 2 * corner);
  return a <= b && a <= c ? left : b <= c ? up : corner;
};

const unfilter = (data: Uint8Array, start: number, rows: number, stride: number, step: number): void => {
  for (let y = 0; y < rows; y++) {
    const row = start + y * (stride + 1) + 1;
    const above = row - stride - 1;
    const filter = data[row - 1];
    if (filter > 4) throw new Error("a line has an unknown filter");
    // The first line has nothing above it, which counts as 0.
    if (!filter || (filter === 2 && !y)) continue;
    for (let x = 0; x < stride; x++) {
      const left = x >= step ? data[row + x - step] : 0;
      const up = y ? data[above + x] : 0;
      data[row + x] += filter === 1 ? left : filter === 2 ? up : filter === 3 ? (left + up) >> 1 : guess(left, up, y && x >= step ? data[above + x - step] : 0);
    }
  }
};

export const openPng = (file: Uint8Array): OpenedPng => {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const packed: Uint8Array[] = [];
  const chunks = new Map<string, Uint8Array>();
  for (let at = 8; at + 12 <= file.length;) {
    const length = view.getUint32(at);
    const name = String.fromCharCode(...file.subarray(at + 4, at + 8));
    if (at + 12 + length > file.length || name === "IEND") break;
    const part = file.subarray(at + 8, at + 8 + length);
    if (name === "IDAT") packed.push(part);
    else if (!chunks.has(name)) chunks.set(name, part);
    at += 12 + length;
  }
  if ((chunks.get("IHDR")?.length ?? 0) < 13) throw new Error("it does not say how large it is");
  const [width, height, depth, kind, interlaced] = [view.getUint32(16), view.getUint32(20), file[24], file[25], file[28]];
  checkSize(width, height);
  const channels = CHANNELS[kind];
  const isKnown = channels && (depth === 8 || (depth === 16 && kind !== 3) || ([1, 2, 4].includes(depth) && (kind === 0 || kind === 3)));
  if (!isKnown || interlaced > 1) throw new Error("its kind does not exist");
  const [palette, clear] = [chunks.get("PLTE"), chunks.get("tRNS")];
  if (kind === 3 && !palette) throw new Error("it has no palette");

  const bits = channels * depth;
  const strideOf = (w: number) => Math.ceil((w * bits) / 8);
  const passes = (interlaced ? PASSES : [[0, 0, 1, 1]]).map(([x, y, dx, dy]) => ({ x, y, dx, dy, w: Math.ceil((width - x) / dx), h: Math.ceil((height - y) / dy) })).filter(({ w, h }) => w > 0 && h > 0);
  const size = passes.reduce((sum, { w, h }) => sum + (strideOf(w) + 1) * h, 0);

  const finish = (data: Uint8Array): Pixels => {
    if (data.length < size) throw new Error("its end is missing");
    const pixels = new Uint8ClampedArray(width * height * 4);
    const most = (1 << Math.min(depth, 8)) - 1;
    const sampleOf = (line: number, i: number): number =>
      depth === 8 ? data[line + i] : depth === 16 ? (data[line + i * 2] << 8) | data[line + i * 2 + 1] : (data[line + ((i * depth) >> 3)] >> (8 - depth - ((i * depth) & 7))) & most;
    const byteOf = (v: number): number => (depth === 8 ? v : depth === 16 ? Math.round(v / 257) : (v * 255) / most);
    // The one color that is meant to be transparent.
    const key = clear && (kind === 0 || kind === 2) ? Array.from({ length: channels }, (_, i) => (clear[i * 2] << 8) | clear[i * 2 + 1]) : null;
    let start = 0;
    for (const { x, y, dx, dy, w, h } of passes) {
      const stride = strideOf(w);
      unfilter(data, start, h, stride, Math.max(1, bits >> 3));
      for (let row = 0; row < h; row++) {
        const line = start + row * (stride + 1) + 1;
        for (let col = 0; col < w; col++) {
          const to = ((y + row * dy) * width + x + col * dx) * 4;
          const at = col * channels;
          const first = sampleOf(line, at);
          if (kind === 3) {
            if (first * 3 + 2 >= palette!.length) throw new Error("a color is not in its palette");
            pixels[to] = palette![first * 3];
            pixels[to + 1] = palette![first * 3 + 1];
            pixels[to + 2] = palette![first * 3 + 2];
            pixels[to + 3] = clear?.[first] ?? 255;
          } else if (channels >= 3) {
            const green = sampleOf(line, at + 1);
            const blue = sampleOf(line, at + 2);
            pixels[to] = byteOf(first);
            pixels[to + 1] = byteOf(green);
            pixels[to + 2] = byteOf(blue);
            pixels[to + 3] = channels === 4 ? byteOf(sampleOf(line, at + 3)) : key && first === key[0] && green === key[1] && blue === key[2] ? 0 : 255;
          } else {
            pixels[to] = pixels[to + 1] = pixels[to + 2] = byteOf(first);
            pixels[to + 3] = channels === 2 ? byteOf(sampleOf(line, at + 1)) : key && first === key[0] ? 0 : 255;
          }
        }
      }
      start += (stride + 1) * h;
    }
    return { data: pixels, width, height };
  };
  const [named, gamma] = [chunks.get("iCCP"), chunks.get("gAMA")];
  const end = named?.indexOf(0) ?? -1;
  return {
    width, height, packed, size, finish, isMoving: chunks.has("acTL"), profile: end > 0 ? named!.subarray(end + 2) : null,
    gamma: gamma && gamma.length >= 4 && !named && !chunks.has("sRGB") ? new DataView(gamma.buffer, gamma.byteOffset).getUint32(0) / 100_000 : null,
  };
};

const CODES = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
const chunk = (name: string, data: Uint8Array): Uint8Array => {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = name.charCodeAt(i);
  out.set(data, 8);
  let sum = 0xffffffff;
  for (let i = 4; i < 8 + data.length; i++) sum = CODES[(sum ^ out[i]) & 255] ^ (sum >>> 8);
  view.setUint32(8 + data.length, (sum ^ 0xffffffff) >>> 0);
  return out;
};

export interface PngToWrite {
  /** To be packed. */
  lines: Uint8Array;
  finish(packed: Uint8Array): Uint8Array;
}
/** Every line gets the filter that leaves the smallest numbers, which pack best. A picture without transparent pixels has no alpha in it. */
export const startPng = ({ data, width, height }: Pixels): PngToWrite => {
  let isClear = false;
  for (let i = 3; i < data.length && !isClear; i += 4) isClear = data[i] < 255;
  const step = isClear ? 4 : 3;
  const stride = width * step;
  const lines = new Uint8Array((stride + 1) * height);
  let line = new Uint8Array(stride);
  let above = new Uint8Array(stride);
  const tried = Array.from({ length: 4 }, () => new Uint8Array(stride));
  for (let y = 0; y < height; y++) {
    for (let x = 0, i = y * width * 4, j = 0; x < width; x++, i += 4, j += step) {
      line[j] = data[i];
      line[j + 1] = data[i + 1];
      line[j + 2] = data[i + 2];
      if (isClear) line[j + 3] = data[i + 3];
    }
    const sums = [0, 0, 0, 0];
    for (let x = 0; x < stride; x++) {
      const left = x >= step ? line[x - step] : 0;
      const up = above[x];
      tried[0][x] = line[x];
      tried[1][x] = line[x] - left;
      tried[2][x] = line[x] - up;
      tried[3][x] = line[x] - guess(left, up, x >= step ? above[x - step] : 0);
      for (let f = 0; f < 4; f++) sums[f] += tried[f][x] < 128 ? tried[f][x] : 256 - tried[f][x];
    }
    const best = sums.indexOf(Math.min(...sums));
    lines[y * (stride + 1)] = best === 3 ? 4 : best;
    lines.set(tried[best], y * (stride + 1) + 1);
    [line, above] = [above, line];
  }
  return {
    lines, finish: (packed) => {
      const head = new Uint8Array(13);
      const view = new DataView(head.buffer);
      view.setUint32(0, width);
      view.setUint32(4, height);
      head.set([8, isClear ? 6 : 2], 8);
      const parts = [Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10), chunk("IHDR", head), chunk("sRGB", Uint8Array.of(0)), chunk("IDAT", packed), chunk("IEND", new Uint8Array(0))];
      const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
      let at = 0;
      for (const part of parts) {
        out.set(part, at);
        at += part.length;
      }
      return out;
    },
  };
};
