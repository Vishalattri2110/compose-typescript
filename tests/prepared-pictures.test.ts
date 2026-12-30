// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
// @ts-expect-error plain JS module
import { createPictures as createOnServer } from "../pictures/node/index.js";
// @ts-expect-error plain JS module
import { picturesForBuild } from "../pictures/node/vite.js";
import type { createPictures as Create } from "../pictures/index.d.ts";
import { readPicture } from "../src/share-image/picture/read-picture.ts";
import { preparedPictures } from "./prepared-pictures.ts";
// @ts-expect-error plain JS module
import { startCodec } from "../pictures/core/start-codec.js";
// @ts-expect-error plain JS module
import { loadCodec } from "../pictures/node/load-codec.js";
// @ts-expect-error plain JS module
import { checksums, listed } from "../pictures/scripts/checksums.mjs";
// @ts-expect-error plain JS module
import { readers } from "../pictures/scripts/share-readers.mjs";

/** These go through whatever is in pictures/codecs, so they also check a new build of the codecs. */
const files = preparedPictures();
const good = new Uint8Array(readFileSync(join(import.meta.dirname, "image-fixtures/scene.jpg")));
const options = { widths: [60], formats: ["webp"] as const };
const TIME = 4_000;
const pictures = (createOnServer as typeof Create)({ threads: 2, atOnce: 1, timeoutMillis: TIME, maxMemory: 400_000_000 });
afterAll(() => pictures.close());

/** Those can be read to a part of them, and nothing in them is wrong enough to stop at. */
const MAY_BE_DRAWN = new Set([
  "PNG: unpacks to 200 MB", "PNG: a color profile that unpacks to 100 MB", "WebP: without its end", "WebP: transparency that is cut", "WebP: transparency full of rubbish", "WebP: transparency that is empty",
  "WebP: transparency that is not packed, and too short", "WebP: transparency packed in an unknown way", "WebP: transparency with codes that do not fit", "WebP: the longest codes in every table",
  "WebP: lossless, with rubbish in its tables", "JPEG: colors packed far too large", "WebP: without colors",
]);

describe("the codecs", () => {
  it("are the files that were built, and the readers those of the framework", async () => {
    expect(await checksums()).toEqual(await listed());
    for (const { file, code } of await readers()) expect(readFileSync(file, "utf8"), file).toBe(code);
  });

  it("end by themselves for every file, without the checks in front of them, and stay within their memory", async () => {
    let seed = 11;
    const random = (below: number) => Math.floor(((seed = (seed * 48271) % 2147483647) / 2147483647) * below);
    for (const [name, wanted] of [["webp-read", /^WebP|^JPEG|web page/], ["jpeg-read", /^JPEG|^WebP|web page/]] as const) {
      const module = await loadCodec(name);
      const own = files.filter((file) => wanted.test(file.name));
      const more = own.flatMap(({ name, bytes }) => Array.from({ length: 12 }, () => {
        const other = Uint8Array.from(bytes);
        for (let i = 0; i < 3; i++) if (other.length) other[random(Math.min(400, other.length))] = random(256);
        return { name: `${name}, changed`, bytes: other };
      }));
      let codec = startCodec(module, 100_000_000);
      for (const { name, bytes } of [...own, ...more]) {
        const start = performance.now();
        try {
          const { data, width, height } = codec.read(bytes, { maxPixels: 5_000_000 });
          expect(data.length, name).toBe(width * height * 4);
        } catch (error) {
          if ((error as Error).name === "AssertionError") throw error;
          codec = startCodec(module, 100_000_000);
        }
        expect(performance.now() - start, name).toBeLessThan(3_000);
      }
      expect(() => codec.read(files.find((file) => file.name === "WebP: moves")!.bytes, { maxPixels: 5_000_000 })).toThrow();
    }
    // Room for the pixels is asked for only after the size was looked at.
    const large = startCodec(await loadCodec("jpeg-read"), 100_000_000);
    expect(() => large.read(files.find(({ name }) => name === "JPEG: far larger than its data")!.bytes, { maxPixels: 1_000_000 })).toThrow("code -3");
  }, 120_000);
});

describe("files made to harm", () => {
  it("there are enough of them", () => expect(files.length).toBeGreaterThanOrEqual(63));

  it("each gets an answer from receive(), in time, and the next person gets a picture", async () => {
    const seen: Record<string, string> = {};
    let [most, slowest] = [0, 0];
    const watch = setInterval(() => (most = Math.max(most, process.memoryUsage().rss)), 20);
    const before = process.memoryUsage().rss;
    for (const { name, bytes } of files) {
      const start = performance.now();
      const [answer, next] = await Promise.all([
        pictures.receive([bytes], options).then((made) => `drawn ${made.length}`, (error) => (error.name === "PictureError" ? error.kind : `another error: ${error}`)),
        pictures.receive([good], options).then((made) => made.length, (error) => error.kind),
      ]);
      slowest = Math.max(slowest, performance.now() - start);
      seen[name] = answer;
      expect(next, `after ${name}`).toBe(1);
    }
    clearInterval(watch);
    const wrong = Object.entries(seen).filter(([name, answer]) => !(["type", "broken", "size"].includes(answer) || (answer === "drawn 1" && MAY_BE_DRAWN.has(name))));
    expect(wrong).toEqual([]);
    expect(slowest).toBeLessThan(TIME + 1_000);
    // The program itself, two threads, and the codecs in them.
    expect(most - before).toBeLessThan(900_000_000);
    if (process.env.SHOW_ANSWERS) console.info(JSON.stringify({ seen, slowest: Math.round(slowest), megabytes: Math.round((most - before) / 1e6) }, null, 1));
  }, 120_000);

  it("a build says which file it is, and does not hang", async () => {
    const { encode } = picturesForBuild({ threads: 2 });
    for (const { name, bytes } of files.filter(({ name }) => !MAY_BE_DRAWN.has(name))) {
      const answer = await encode({ content: bytes, file: `${name}.jpg`, width: 20, height: 20, format: "webp" }).then(() => "drawn", (error: Error) => error.name);
      expect(answer, name).toBe("PictureError");
    }
    expect((await encode({ content: good, file: "good.jpg", width: 20, height: 20, format: "webp" })).length).toBeGreaterThan(20);
  }, 120_000);

  it("a card that shows one of them is an error, and nothing worse", () => {
    for (const { name, bytes } of files) {
      const start = performance.now();
      const answer = (() => {
        try {
          return readPicture(bytes).data.length > 0 ? "drawn" : "empty";
        } catch (error) {
          return error instanceof Error ? "error" : "else";
        }
      })();
      // Of one that moves, a card shows the first picture.
      if (!MAY_BE_DRAWN.has(name) && name !== "PNG: moves") expect(answer, name).toBe("error");
      expect(performance.now() - start, name).toBeLessThan(2_500);
    }
  }, 120_000);
});
