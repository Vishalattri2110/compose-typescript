// @vitest-environment node
import { execFile } from "node:child_process";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { deflateSync } from "node:zlib";
import { afterAll, describe, expect, it } from "vitest";
import { readImageInfo } from "../src/image/index.ts";
// @ts-expect-error plain JS module
import { applyProfile } from "../pictures/core/color-profile.js";
// @ts-expect-error plain JS module
import { upright } from "../pictures/core/orientation.js";
// @ts-expect-error plain JS module
import { readPng, writePng } from "../pictures/core/png.js";
// @ts-expect-error plain JS module
import { resize } from "../pictures/core/resize.js";
// @ts-expect-error plain JS module
import { createPictures as createOnServer } from "../pictures/node/index.js";
import type { createPictures as Create, MadePicture, Pictures, ServerLimits } from "../pictures/index.d.ts";
import { jpeg, png } from "./image-fixtures/pictures.ts";

type Pixels = { data: Uint8ClampedArray; width: number; height: number };
const createPictures = createOnServer as typeof Create;
const PACKAGE = join(import.meta.dirname, "../pictures");

const draw = (width: number, height: number, colorAt: (x: number, y: number) => number[]): Pixels => {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set(colorAt(x, y), (y * width + x) * 4);
  return { data, width, height };
};
const at = ({ data, width }: Pixels, x: number, y: number) => [...data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)];
/** Something with colors, edges, and slow changes. */
const scene = (width = 300, height = 200) => draw(width, height, (x, y) => ((x - 90) ** 2 + (y - 90) ** 2 < 3000 ? [220, 40, 30, 255] : [(x * 255) / width, (y * 255) / height, 120, 255]));
const file = (pixels: Pixels): Promise<Uint8Array> => writePng(pixels);
const difference = (a: Pixels, b: Pixels) => a.data.reduce((sum, v, i) => sum + Math.abs(v - b.data[i]), 0) / a.data.length;

const open: Pictures[] = [];
const pictures = (limits?: ServerLimits) => {
  const made = createPictures({ threads: 2, ...limits });
  open.push(made);
  return made;
};
afterAll(() => open.forEach((one) => one.close()));
const kindOf = (work: Promise<unknown>) => work.then(() => "fine", (error) => error.kind ?? String(error));

describe("making a picture smaller", () => {
  it("adds up light, and not the numbers that stand for it", () => {
    const board = draw(64, 64, (x, y) => ((x + y) % 2 ? [255, 255, 255, 255] : [0, 0, 0, 255]));
    // Half the light of white is 188. The mean of the numbers would be 128, which is far too dark.
    expect(at(resize(board, { width: 8, height: 8 }), 4, 4)).toEqual([188, 188, 188, 255]);
    const plain = draw(50, 40, () => [12, 200, 77, 255]);
    expect(new Set(resize(plain, { width: 13, height: 9 }).data)).toEqual(new Set([12, 200, 77, 255]));
  });

  it("does not let the color behind transparent pixels into the edges", () => {
    const half = draw(80, 80, (x) => (x < 40 ? [255, 0, 0, 255] : [0, 255, 0, 0]));
    const small = resize(half, { width: 9, height: 9 });
    const [r, g, , a] = at(small, 4, 4);
    expect([r, g]).toEqual([255, 0]);
    expect(a).toBeGreaterThan(90);
    expect(a).toBeLessThan(165);
  });

  it("turns a photo the way the camera was held", () => {
    const stored = draw(3, 2, (x, y) => [x, y, 0, 255]);
    const corner = (orientation: number) => {
      const turned = upright(stored, orientation);
      return [turned.width, turned.height, ...at(turned, 0, 0).slice(0, 2), ...at(turned, turned.width - 1, 0).slice(0, 2)];
    };
    expect([1, 2, 3, 4, 5, 6, 7, 8].map(corner)).toEqual([
      [3, 2, 0, 0, 2, 0], [3, 2, 2, 0, 0, 0], [3, 2, 2, 1, 0, 1], [3, 2, 0, 1, 2, 1], [2, 3, 0, 0, 0, 1], [2, 3, 0, 1, 0, 0], [2, 3, 2, 1, 2, 0], [2, 3, 2, 0, 2, 1],
    ]);
  });

  it("turns the colors of a wide screen into those that every screen has", () => {
    const profile = displayP3();
    const pixels = draw(4, 1, (x) => [[255, 0, 0, 255], [128, 128, 128, 255], [200, 120, 80, 255], [255, 255, 255, 255]][x]);
    expect(applyProfile(pixels, profile)).toBe(true);
    // Worked out with the matrices of CSS Color 4, which are others than those of profiles: color(display-p3 0.784 0.471 0.314).
    expect(at(pixels, 2, 0).map((v, i) => Math.abs(v - [213, 115, 70, 255][i]) <= 2)).toEqual([true, true, true, true]);
    expect(at(pixels, 0, 0)).toEqual([255, 0, 0, 255]);
    for (const x of [1, 3]) expect(Math.max(...at(pixels, x, 0).slice(0, 3)) - Math.min(...at(pixels, x, 0).slice(0, 3))).toBeLessThanOrEqual(1);
    expect(applyProfile(draw(1, 1, () => [1, 2, 3, 255]), new Uint8Array(300))).toBe(false);
  });
});

/** A profile like the one in photos of phones: three colors and one curve. */
const displayP3 = (): Uint8Array => {
  const tags: [string, number[]][] = [["rXYZ", [0.51512, 0.2412, -0.00105]], ["gXYZ", [0.29198, 0.69225, 0.04189]], ["bXYZ", [0.1571, 0.06657, 0.78407]]];
  const out = new DataView(new ArrayBuffer(400));
  const text = (where: number, word: string) => [...word].forEach((c, i) => out.setUint8(where + i, c.charCodeAt(0)));
  const fixed = (where: number, v: number) => out.setInt32(where, Math.round(v * 65536));
  text(16, "RGB ");
  text(20, "XYZ ");
  out.setUint32(128, 6);
  let entry = 132;
  const tag = (name: string, where: number) => {
    text(entry, name);
    out.setUint32(entry + 4, where);
    entry += 12;
  };
  tags.forEach(([name, xyz], i) => {
    tag(name, 220 + i * 20);
    xyz.forEach((v, k) => fixed(220 + i * 20 + 8 + k * 4, v));
  });
  text(300, "para");
  out.setUint16(308, 3);
  [2.4, 1 / 1.055, 0.055 / 1.055, 1 / 12.92, 0.04045].forEach((v, i) => fixed(312 + i * 4, v));
  for (const name of ["rTRC", "gTRC", "bTRC"]) tag(name, 300);
  return new Uint8Array(out.buffer);
};

/** A PNG of any kind, from lines that are filtered already. */
const rawPng = (head: number[], lines: Uint8Array, more: [string, Uint8Array][] = []): Uint8Array => {
  const part = (name: string, data: Uint8Array) => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    out.write(name, 4, "latin1");
    out.set(data, 8);
    return out;
  };
  const [width, height, depth, kind, interlaced = 0] = head;
  const first = Buffer.alloc(13);
  first.writeUInt32BE(width, 0);
  first.writeUInt32BE(height, 4);
  first.set([depth, kind, 0, 0, interlaced], 8);
  return Buffer.concat([Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10), part("IHDR", first), ...more.map(([name, data]) => part(name, data)), part("IDAT", deflateSync(lines)), part("IEND", new Uint8Array(0))]);
};

describe("PNG", () => {
  it("comes back as it was written", async () => {
    for (const pixels of [scene(61, 47), draw(20, 20, (x, y) => [x * 9, y * 9, 0, x * 12])]) {
      expect((await readPng(await writePng(pixels))).pixels).toEqual(pixels);
    }
  });

  it("is read in its other kinds: palette, few bits, sixteen bits, and interlaced", async () => {
    const palette = await readPng(rawPng([3, 1, 2, 3], Uint8Array.of(0, 0b00011000), [["PLTE", Uint8Array.of(10, 20, 30, 40, 50, 60, 70, 80, 90)], ["tRNS", Uint8Array.of(255, 0)]]));
    expect([at(palette.pixels, 0, 0), at(palette.pixels, 1, 0), at(palette.pixels, 2, 0)]).toEqual([[10, 20, 30, 255], [40, 50, 60, 0], [70, 80, 90, 255]]);
    const deep = await readPng(rawPng([1, 1, 16, 4], Uint8Array.of(0, 0x80, 0x80, 0xff, 0xff)));
    expect(at(deep.pixels, 0, 0)).toEqual([128, 128, 128, 255]);
    // Two by two pixels come in the passes 1, 6, and 7.
    const woven = await readPng(rawPng([2, 2, 8, 0, 1], Uint8Array.of(0, 1, 0, 2, 0, 3, 4)));
    expect([at(woven.pixels, 0, 0)[0], at(woven.pixels, 1, 0)[0], at(woven.pixels, 0, 1)[0], at(woven.pixels, 1, 1)[0]]).toEqual([1, 2, 3, 4]);
  });
});

describe("on a server", () => {
  it("makes every size in every format, and never a larger one", async () => {
    const made = await pictures().make(await file(scene()), { widths: [120, 5000], formats: ["avif", "webp", "jpeg", "png"] });
    expect(made.map(({ format, width, height }) => `${format} ${width} ${height}`)).toEqual(["avif 120 80", "webp 120 80", "jpeg 120 80", "png 120 80", "avif 300 200", "webp 300 200", "jpeg 300 200", "png 300 200"]);
    for (const { bytes, width, height, type, format } of made) {
      expect(await readImageInfo(new Blob([bytes as BlobPart]))).toMatchObject({ type: format, width, height });
      expect(type).toBe(`image/${format}`);
    }
    // What was written shows the same as what was given.
    const again = await pictures().make(made[5].bytes, { formats: ["png"] });
    expect(difference((await readPng(again[0].bytes)).pixels, scene())).toBeLessThan(4);
  }, 60_000);

  it("refuses what is too large by what it says about itself, before anything is unpacked", async () => {
    const one = pictures({ maxBytes: 3000, maxPixels: 1_000_000 });
    expect(await kindOf(one.make(new Uint8Array(3001)))).toBe("size");
    const huge = rawPng([16_000, 16_000, 8, 6], new Uint8Array(100));
    expect(await kindOf(one.make(huge))).toBe("size");
    expect(await kindOf(one.make(rawPng([60_000, 2, 8, 6], new Uint8Array(100))))).toBe("size");
  });

  it("does not fill the memory with a small file that unpacks to a large one", async () => {
    const bomb = rawPng([10, 10, 8, 6], new Uint8Array(200_000_000));
    expect(bomb.length).toBeLessThan(300_000);
    const before = process.memoryUsage().rss;
    const [made] = await pictures().make(bomb, { formats: ["png"] });
    expect(made.width).toBe(10);
    expect(process.memoryUsage().rss - before).toBeLessThan(150_000_000);
  }, 30_000);

  it("names what it cannot read", async () => {
    const one = pictures();
    expect(await kindOf(one.make(new TextEncoder().encode("GIF89a and more")))).toBe("type");
    expect(await kindOf(one.make(new TextEncoder().encode("<svg onload=alert(1)>")))).toBe("type");
    // The fixtures have a head, and nothing that could be drawn.
    expect(await kindOf(one.make(jpeg({ width: 30, height: 20 })))).toBe("broken");
    expect(await kindOf(one.make(png({ width: 30, height: 20 })))).toBe("broken");
  });

  it("ends for every broken file, and goes on with the next one", async () => {
    const one = pictures({ timeoutMillis: 10_000, maxPixels: 2_000_000 });
    const good = await one.make(await file(scene(160, 120)), { formats: ["webp", "jpeg", "png"] });
    let seed = 7;
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    for (let i = 0; i < 90; i++) {
      const bytes = Uint8Array.from(good[i % 3].bytes);
      for (let n = 0; n < 1 + (i % 6); n++) bytes[Math.floor(random() * bytes.length)] = Math.floor(random() * 256);
      const cut = i % 5 === 0 ? bytes.subarray(0, Math.floor(random() * bytes.length)) : bytes;
      expect(["fine", "broken", "type", "size"]).toContain(await kindOf(one.make(cut, { widths: [40] })));
    }
    expect(await one.make(await file(scene()), { widths: [40] })).toHaveLength(1);
  }, 60_000);

  it("stops a picture that takes too long, and refuses more than it can keep waiting", async () => {
    const large = await file(scene(1500, 1500));
    const slow = pictures({ timeoutMillis: 150 });
    const start = performance.now();
    expect(await kindOf(slow.make(large, { formats: ["avif"] }))).toBe("time");
    expect(performance.now() - start).toBeLessThan(1500);
    const busy = pictures({ atOnce: 1, maxWaiting: 1 });
    const small = await file(scene(60, 40));
    const all = await Promise.all([1, 2, 3].map(() => kindOf(busy.make(small))));
    expect(all).toEqual(["fine", "fine", "busy"]);
    const control = new AbortController();
    const given = pictures().make(large, { formats: ["avif"] }, { signal: control.signal });
    control.abort(new Error("gone"));
    await expect(given).rejects.toThrow("gone");
  }, 30_000);

  it("goes on answering while it works", async () => {
    const work = pictures().make(await file(scene(1200, 1200)), { widths: [300, 600, 1200], formats: ["webp"] });
    let [longest, last] = [0, performance.now()];
    const timer = setInterval(() => {
      longest = Math.max(longest, performance.now() - last);
      last = performance.now();
    }, 5);
    await work;
    clearInterval(timer);
    expect(longest).toBeLessThan(250);
  }, 30_000);
});

describe("an upload", () => {
  const options = { widths: [60, 200], formats: ["webp"] as const, quality: 80 };
  const makeAs = async (pixels: Pixels) => (await pictures().make(await file(pixels), options)).map(({ bytes }) => bytes);
  const sizes = (made: MadePicture[]) => made.map(({ width, height }) => [width, height]);

  it("gives the same pictures whether the browser or the server made them", async () => {
    const [fromServer, fromBrowser] = [await pictures().receive([await file(scene())], options), await pictures().receive(await makeAs(scene()), options)];
    expect([...new Set(fromServer.map(({ madeIn }) => madeIn)), ...new Set(fromBrowser.map(({ madeIn }) => madeIn))]).toEqual(["server", "browser"]);
    expect(sizes(fromBrowser)).toEqual(sizes(fromServer));
    expect(sizes(fromBrowser)).toEqual([[60, 40], [200, 133]]);
  });

  it("takes what a browser has drawn on a canvas, which always has a profile in it", async () => {
    const drawn = new Uint8Array(await readFile(join(import.meta.dirname, "image-fixtures/canvas.webp")));
    expect(Buffer.from(drawn).includes("ICCP")).toBe(true);
    const [made] = await pictures().receive([drawn], {});
    expect([made.madeIn, made.width, Buffer.from(made.bytes).includes("ICCP")]).toEqual(["browser", 60, false]);
    // One with other colors is made again, or they would be wrong without the profile.
    const at = Buffer.from(drawn).indexOf("ICCP") + 8;
    const wide = Buffer.from(displayP3());
    const other = Buffer.concat([drawn.subarray(0, at - 4), Buffer.from([wide.length & 255, wide.length >> 8, 0, 0]), wide, drawn.subarray(at + 456)]);
    other.writeUInt32LE(other.length - 8, 4);
    expect((await pictures().receive([new Uint8Array(other)], {}))[0].madeIn).toBe("server");
  });

  it("believes nothing that a browser says", async () => {
    const [small, large] = await makeAs(scene());
    const [other] = await makeAs(draw(300, 200, (x) => (x % 40 < 20 ? [0, 0, 0, 255] : [250, 250, 0, 255])));
    const one = pictures();
    expect(await kindOf(one.receive([other, large], options))).toBe("type");
    expect(await kindOf(one.receive([small, large, large], options))).toBe("type");
    expect(await kindOf(one.receive([large, large], options))).toBe("type");
    expect(await kindOf(one.receive([], options))).toBe("type");
    const lie = Uint8Array.from(large);
    lie.fill(0, 60);
    expect(await kindOf(one.receive([small, lie], options))).toMatch(/broken|type/);
  });

  it("cuts off whatever is not the picture", async () => {
    const [small, large] = await makeAs(scene());
    const hidden = Buffer.concat([large, Buffer.from("<script>alert(1)</script>")]);
    const secret = Buffer.concat([large.subarray(0, 12), large.subarray(12), Buffer.from("EXIF"), Buffer.from([8, 0, 0, 0]), Buffer.from("GPS here")]);
    secret.writeUInt32LE(secret.length - 8, 4);
    for (const file of [hidden, secret]) {
      const made = await pictures().receive([small, file], options);
      expect(Buffer.from(made[1].bytes).equals(Buffer.from(large))).toBe(true);
    }
  });
});

describe("where it runs", () => {
  it("needs Node only in the folder for it", async () => {
    for (const folder of ["core", "core/shared", "codecs", "browser", "single"]) {
      for (const name of (await readdir(join(PACKAGE, folder))).filter((name) => name.endsWith(".js"))) {
        expect(await readFile(join(PACKAGE, folder, name), "utf8"), `${folder}/${name}`).not.toMatch(/from "(node:|\.\.\/node)|\bBuffer\b|process\./);
      }
    }
  });

  it("works without threads, and where no code may be made from text", async () => {
    const dir = await mkdtemp(join(import.meta.dirname, ".single-"));
    try {
      await writeFile(join(dir, "photo.png"), await file(scene()));
      await writeFile(join(dir, "run.mjs"), `import { readFile } from "node:fs/promises";
import { createPictures } from ${JSON.stringify(join(PACKAGE, "single/index.js"))};
import { loadCodec } from ${JSON.stringify(join(PACKAGE, "node/load-codec.js"))};
const codecs = Object.fromEntries(await Promise.all(["webp-write", "webp-read"].map(async (name) => [name, await loadCodec(name)])));
const pictures = createPictures({ codecs });
const made = await pictures.make(new Uint8Array(await readFile(${JSON.stringify(join(dir, "photo.png"))})), { widths: [50, 100] });
const again = await pictures.receive(made.map(({ bytes }) => bytes), { widths: [50, 100] });
console.log(JSON.stringify(again.map(({ width, madeIn }) => [width, madeIn])));
`);
      const { stdout } = await promisify(execFile)(process.execPath, ["--disallow-code-generation-from-strings", join(dir, "run.mjs")]);
      expect(JSON.parse(stdout)).toEqual([[50, "browser"], [100, "browser"]]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }, 30_000);
});
