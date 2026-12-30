import { checkSize, type Pixels } from "./pixels.ts";

const ZIGZAG = [
  0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28,
  35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63,
];
/** A photo sent in more steps than this was made to keep somebody busy. */
const MOST_SCANS = 100;
const MOST_MISSING = 16;
const NOTHING = new Int16Array(0);

interface Component {
  id: number; h: number; v: number; table: number;
  /** Blocks of 8 × 8, in full steps of the picture. */
  across: number; down: number;
  blocks: Int16Array;
  dc: number; dcTable: Huffman; acTable: Huffman;
}
/** By code length: the first code, the last one, and where its values start. */
interface Huffman { most: Int32Array; offset: Int32Array; values: Uint8Array; quick: Int16Array }

const huffman = (counts: Uint8Array, values: Uint8Array): Huffman => {
  const [most, offset, quick] = [new Int32Array(18).fill(-1), new Int32Array(18), new Int16Array(256).fill(-1)];
  let [code, at] = [0, 0];
  for (let length = 1; length <= 16; length++, code <<= 1) {
    offset[length] = at - code;
    for (let i = 0; i < counts[length - 1]; i++, code++, at++) {
      // Most codes are short, and are found at once.
      if (length <= 8) quick.fill((length << 8) | values[at], code << (8 - length), (code + 1) << (8 - length));
    }
    if (counts[length - 1]) most[length] = code - 1;
    if (code > 1 << length) throw new Error("its codes are not possible");
  }
  return { most, offset, values, quick };
};

/** The bits between two markers. */
class Bits {
  private held = 0;
  private count = 0;
  private missing = 0;
  private readonly file: Uint8Array;
  at: number;
  constructor(file: Uint8Array, at: number) {
    this.file = file;
    this.at = at;
  }
  private fill(): void {
    while (this.count <= 16) {
      let byte = 0;
      // A few bytes are read ahead, and some programs leave out the last ones. When more is missing, the rest of the picture would be gray.
      if (this.at < this.file.length && !(this.file[this.at] === 0xff && this.file[this.at + 1] !== 0)) {
        byte = this.file[this.at];
        this.at += byte === 0xff ? 2 : 1;
      } else if (++this.missing > MOST_MISSING) throw new Error("its end is missing");
      this.held = (this.held << 8) | byte;
      this.count += 8;
    }
  }
  read(length: number): number {
    if (!length) return 0;
    this.fill();
    this.count -= length;
    const value = (this.held >>> this.count) & ((1 << length) - 1);
    this.held &= (1 << this.count) - 1;
    return value;
  }
  /** A number with its sign, the way JPEG packs it. */
  signed(length: number): number {
    const value = this.read(length);
    return length && value < 1 << (length - 1) ? value - (1 << length) + 1 : value;
  }
  symbol({ most, offset, values, quick }: Huffman): number {
    this.fill();
    const found = quick[(this.held >>> (this.count - 8)) & 255];
    if (found >= 0) {
      this.count -= found >> 8;
      this.held &= (1 << this.count) - 1;
      return found & 255;
    }
    let code = 0;
    for (let length = 1; length <= 16; length++) {
      code = (code << 1) | this.read(1);
      if (code <= most[length]) return values[offset[length] + code] ?? 0;
    }
    throw new Error("its data has a code that does not exist");
  }
  /** Goes on behind the next marker for a new start. */
  restart(): void {
    this.held = this.count = this.missing = 0;
    while (this.at + 1 < this.file.length && !(this.file[this.at] === 0xff && this.file[this.at + 1] >= 0xd0 && this.file[this.at + 1] <= 0xd7)) {
      if (this.file[this.at] === 0xff && this.file[this.at + 1] !== 0 && this.file[this.at + 1] !== 0xff) return;
      this.at++;
    }
    this.at += 2;
  }
}

interface Scan { from: number; to: number; high: number; low: number; isProgressive: boolean }

/** Reads one block, or one step of it. Returns how many blocks after it have nothing more in this scan. */
const readBlock = (bits: Bits, c: Component, at: number, { from, to, high, low, isProgressive }: Scan, skipped: number): number => {
  const { blocks } = c;
  if (from === 0) {
    if (high) {
      if (bits.read(1)) blocks[at] |= 1 << low;
    } else {
      c.dc += bits.signed(Math.min(16, bits.symbol(c.dcTable)));
      blocks[at] = c.dc << low;
    }
    if (isProgressive) return 0;
  }
  let k = Math.max(1, from);
  if (!high) {
    if (skipped) return skipped - 1;
    while (k <= to) {
      const symbol = bits.symbol(c.acTable);
      const [run, size] = [symbol >> 4, symbol & 15];
      if (!size) {
        if (run === 15) k += 16;
        else return isProgressive ? (1 << run) + bits.read(run) - 1 : 0;
        continue;
      }
      k += run;
      if (k > 63) throw new Error("a block is too long");
      blocks[at + ZIGZAG[k++]] = bits.signed(size) << low;
    }
    return 0;
  }
  // One more digit for the numbers that are there already, and in between the new ones.
  const step = 1 << low;
  const refine = (place: number) => {
    if (bits.read(1) && !(blocks[place] & step)) blocks[place] += blocks[place] > 0 ? step : -step;
  };
  if (!skipped) {
    while (k <= to) {
      const symbol = bits.symbol(c.acTable);
      let run = symbol >> 4;
      let value = 0;
      if (symbol & 15) value = bits.read(1) ? step : -step;
      else if (run < 15) {
        skipped = (1 << run) + bits.read(run);
        break;
      }
      for (; k <= to; k++) {
        const place = at + ZIGZAG[k];
        if (blocks[place]) refine(place);
        else if (run-- === 0) {
          if (value) blocks[place] = value;
          k++;
          break;
        }
      }
    }
  }
  if (!skipped) return 0;
  for (; k <= to; k++) if (blocks[at + ZIGZAG[k]]) refine(at + ZIGZAG[k]);
  return skipped - 1;
};

/** What the fast transform below leaves out, so it goes into the table: https://doi.org/10.1016/B978-0-08-092534-9.50014-4 (Arai, Agui, Nakajima). */
const SCALE = [1, 1.387039845, 1.306562965, 1.175875602, 1, 0.785694958, 0.5411961, 0.275899379];
const factorsOf = (table: Uint16Array): Float32Array => Float32Array.from({ length: 64 }, (_, i) => (table[i] * SCALE[i >> 3] * SCALE[i & 7]) / 8);

const middle = new Float32Array(64);
/** From waves to 8 × 8 pixels, first down the columns and then along the lines. Most blocks have only a few waves. */
const toPixels = (blocks: Int16Array, at: number, factors: Float32Array, out: Uint8ClampedArray, to: number, stride: number): void => {
  let last = 63;
  while (last > 0 && blocks[at + last] === 0) last--;
  if (last === 0) {
    const value = blocks[at] * factors[0] + 128;
    for (let y = 0; y < 8; y++) out.fill(value, to + y * stride, to + y * stride + 8);
    return;
  }
  for (let i = 0; i < 16; i++) {
    const isDown = i < 8;
    const base = isDown ? i : (i - 8) * 8;
    const step = isDown ? 8 : 1;
    const source = isDown ? blocks : middle;
    const from = isDown ? at + base : base;
    let v0 = source[from];
    let v1 = source[from + step];
    let v2 = source[from + 2 * step];
    let v3 = source[from + 3 * step];
    let v4 = source[from + 4 * step];
    let v5 = source[from + 5 * step];
    let v6 = source[from + 6 * step];
    let v7 = source[from + 7 * step];
    if (isDown) {
      v0 *= factors[base];
      if (!(v1 || v2 || v3 || v4 || v5 || v6 || v7)) {
        for (let y = 0; y < 64; y += 8) middle[base + y] = v0;
        continue;
      }
      v1 *= factors[base + 8];
      v2 *= factors[base + 16];
      v3 *= factors[base + 24];
      v4 *= factors[base + 32];
      v5 *= factors[base + 40];
      v6 *= factors[base + 48];
      v7 *= factors[base + 56];
    }
    const a0 = v0 + v4;
    const a1 = v0 - v4;
    const a3 = v2 + v6;
    const a2 = (v2 - v6) * 1.414213562 - a3;
    const e0 = a0 + a3;
    const e3 = a0 - a3;
    const e1 = a1 + a2;
    const e2 = a1 - a2;
    const z3 = v5 + v3;
    const z0 = v5 - v3;
    const z1 = v1 + v7;
    const z2 = v1 - v7;
    const o7 = z1 + z3;
    const z5 = (z0 + z2) * 1.847759065;
    const o6 = z5 - z0 * 2.61312593 - o7;
    const o5 = (z1 - z3) * 1.414213562 - o6;
    const o4 = z5 - z2 * 1.0823922 - o5;
    if (isDown) {
      middle[base] = e0 + o7;
      middle[base + 56] = e0 - o7;
      middle[base + 8] = e1 + o6;
      middle[base + 48] = e1 - o6;
      middle[base + 16] = e2 + o5;
      middle[base + 40] = e2 - o5;
      middle[base + 24] = e3 + o4;
      middle[base + 32] = e3 - o4;
    } else {
      const line = to + (i - 8) * stride;
      out[line] = e0 + o7 + 128;
      out[line + 7] = e0 - o7 + 128;
      out[line + 1] = e1 + o6 + 128;
      out[line + 6] = e1 - o6 + 128;
      out[line + 2] = e2 + o5 + 128;
      out[line + 5] = e2 - o5 + 128;
      out[line + 3] = e3 + o4 + 128;
      out[line + 4] = e3 - o4 + 128;
    }
  }
};

interface Plane { data: Uint8ClampedArray; stride: number; width: number; height: number }
/**
 * One line of a color in the full width. Colors are often stored in half the size, and in between they go over into each other, or edges would
 * have steps.
 */
const lineOf = ({ data, stride, width, height }: Plane, y: number, sx: number, sy: number, out: Float32Array, blended: Float32Array): void => {
  const at = Math.max(0, (y + 0.5) * sy - 0.5);
  const first = Math.min(at | 0, height - 1);
  const share = at - first;
  const [from, next] = [first * stride, Math.min(first + 1, height - 1) * stride];
  if (sx === 1 && !share) {
    for (let x = 0; x < out.length; x++) out[x] = data[from + x];
    return;
  }
  for (let x = 0; x < width; x++) blended[x] = data[from + x] + (data[next + x] - data[from + x]) * share;
  for (let x = 0; x < out.length; x++) {
    const place = Math.max(0, (x + 0.5) * sx - 0.5);
    const left = Math.min(place | 0, width - 1);
    out[x] = blended[left] + (blended[Math.min(left + 1, width - 1)] - blended[left]) * (place - left);
  }
};

/** The pixels as they are stored. How the camera was held is for upright(). */
export const readJpeg = (file: Uint8Array): Pixels => {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const tables: Uint16Array[] = [];
  const codes: Huffman[] = [];
  let components: Component[] = [];
  let [width, height, interval, scans, mostH, mostV] = [0, 0, 0, 0, 1, 1];
  let [isProgressive, isRgb, hasEnd] = [false, false, false];

  for (let at = 2; at + 2 <= file.length;) {
    if (file[at] !== 0xff) { at++; continue; }
    const marker = file[at + 1];
    if (marker === 0xff || marker === 0 || (marker >= 0xd0 && marker <= 0xd8)) { at += marker === 0xff ? 1 : 2; continue; }
    hasEnd = marker === 0xd9;
    if (hasEnd) break;
    if (at + 4 > file.length) break;
    const end = at + 2 + view.getUint16(at + 2);
    if (end > file.length || end < at + 4) throw new Error("its end is missing");
    const part = file.subarray(at + 4, end);
    at = end;
    if (marker === 0xee && part.length >= 12 && String.fromCharCode(...part.subarray(0, 5)) === "Adobe") isRgb = part[11] === 0;
    else if (marker === 0xdd) interval = (part[0] << 8) | part[1];
    else if (marker === 0xdb) {
      for (let i = 0; i < part.length;) {
        const [wide, id] = [part[i] >> 4, part[i++] & 3];
        const table = (tables[id] = new Uint16Array(64));
        for (let k = 0; k < 64; k++, i += wide ? 2 : 1) table[ZIGZAG[k]] = wide ? (part[i] << 8) | part[i + 1] : part[i];
      }
    } else if (marker === 0xc4) {
      for (let i = 0; i + 17 <= part.length;) {
        const counts = part.subarray(i + 1, i + 17);
        const size = counts.reduce((sum, n) => sum + n, 0);
        codes[((part[i] >> 4) & 1) * 4 + (part[i] & 3)] = huffman(counts, part.subarray(i + 17, i + 17 + size));
        i += 17 + size;
      }
    } else if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc8 && marker !== 0xcc) {
      if (marker > 0xc2) throw new Error("it is of a kind that browsers do not show either");
      if (components.length) throw new Error("it has two pictures in one");
      isProgressive = marker === 0xc2;
      [height, width] = [(part[1] << 8) | part[2], (part[3] << 8) | part[4]];
      checkSize(width, height);
      if (part[0] !== 8 || (part[5] !== 1 && part[5] !== 3)) throw new Error(part[5] === 4 ? "it is made for printing (CMYK). Save it with RGB colors" : "it has an unusual number of colors");
      const read = Array.from({ length: part[5] }, (_, i) => ({ id: part[6 + i * 3], h: part[7 + i * 3] >> 4, v: part[7 + i * 3] & 15, table: part[8 + i * 3] & 3 }));
      if (read.some(({ h, v }) => h < 1 || h > 4 || v < 1 || v > 4)) throw new Error("its colors are packed in an unknown way");
      if (read.length === 1) [read[0].h, read[0].v] = [1, 1];
      [mostH, mostV] = [Math.max(...read.map(({ h }) => h)), Math.max(...read.map(({ v }) => v))];
      components = read.map((c) => {
        const [across, down] = [Math.ceil(width / (8 * mostH)) * c.h, Math.ceil(height / (8 * mostV)) * c.v];
        return { ...c, across, down, blocks: new Int16Array(across * down * 64), dc: 0, dcTable: codes[0], acTable: codes[4] };
      });
    } else if (marker === 0xda) {
      if (!components.length) throw new Error("it does not say how large it is");
      if (++scans > MOST_SCANS) throw new Error("it is sent in too many steps");
      const count = part[0];
      const used = Array.from({ length: count }, (_, i) => {
        const c = components.find(({ id }) => id === part[1 + i * 2]);
        if (!c) throw new Error("a color is missing");
        return Object.assign(c, { dcTable: codes[(part[2 + i * 2] >> 4) & 3], acTable: codes[4 + (part[2 + i * 2] & 3)], dc: 0 });
      });
      const [from, to, step] = [part[1 + count * 2], Math.min(63, part[2 + count * 2]), part[3 + count * 2]];
      const scan: Scan = isProgressive ? { from, to, high: step >> 4, low: step & 15, isProgressive } : { from: 0, to: 63, high: 0, low: 0, isProgressive };
      if (used.some((c) => (scan.from === 0 && !scan.high && !c.dcTable) || ((scan.to > 0 && !isProgressive || scan.from > 0) && !c.acTable))) throw new Error("its codes are missing");
      if (scan.from > 0 && count > 1) throw new Error("its steps are in the wrong order");
      const bits = new Bits(file, at);
      const [only] = used;
      // Alone, a color has only the blocks that are seen. Together they come in groups that fill the same square.
      const [w, h] = count === 1 ? [Math.ceil(Math.ceil((width * only.h) / mostH) / 8), Math.ceil(Math.ceil((height * only.v) / mostV) / 8)] : [Math.ceil(width / (8 * mostH)), Math.ceil(height / (8 * mostV))];
      let skipped = 0;
      for (let i = 0; i < w * h; i++) {
        if (interval && i && i % interval === 0) {
          bits.restart();
          skipped = 0;
          for (const c of used) c.dc = 0;
        }
        const [x, y] = [i % w, Math.floor(i / w)];
        if (count === 1) skipped = readBlock(bits, only, (y * only.across + x) * 64, scan, skipped);
        else for (const c of used) for (let v = 0; v < c.v; v++) for (let u = 0; u < c.h; u++) readBlock(bits, c, ((y * c.v + v) * c.across + x * c.h + u) * 64, scan, 0);
      }
      at = bits.at;
    }
  }
  if (!components.length || !scans) throw new Error("there is no picture in it");
  // Without its later steps, one that comes in steps is only a rough picture.
  if (isProgressive && !hasEnd) throw new Error("its end is missing");

  const planes = components.map((c): Plane & { sx: number; sy: number } => {
    const table = tables[c.table];
    if (!table) throw new Error("a table is missing");
    const factors = factorsOf(table);
    const stride = c.across * 8;
    const plane = new Uint8ClampedArray(stride * c.down * 8);
    for (let row = 0, i = 0; row < c.down; row++) for (let col = 0; col < c.across; col++, i += 64) toPixels(c.blocks, i, factors, plane, row * 8 * stride + col * 8, stride);
    c.blocks = NOTHING;
    return { data: plane, stride, width: Math.ceil((width * c.h) / mostH), height: Math.ceil((height * c.v) / mostV), sx: c.h / mostH, sy: c.v / mostV };
  });
  const data = new Uint8ClampedArray(width * height * 4);
  const lines = planes.map(() => new Float32Array(width));
  const blended = new Float32Array(width + 8);
  const [luma, blue, red] = lines;
  for (let y = 0, to = 0; y < height; y++) {
    for (let i = 0; i < planes.length; i++) lineOf(planes[i], y, planes[i].sx, planes[i].sy, lines[i], blended);
    for (let x = 0; x < width; x++, to += 4) {
      const l = luma[x];
      data[to + 3] = 255;
      if (!blue) data[to] = data[to + 1] = data[to + 2] = l;
      else if (isRgb) {
        data[to] = l;
        data[to + 1] = blue[x];
        data[to + 2] = red[x];
      } else {
        const b = blue[x] - 128;
        const r = red[x] - 128;
        data[to] = l + 1.402 * r;
        data[to + 1] = l - 0.344136 * b - 0.714136 * r;
        data[to + 2] = l + 1.772 * b;
      }
    }
  }
  return { data, width, height };
};
