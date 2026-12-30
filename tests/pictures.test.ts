// @vitest-environment node
import { cp, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createLogger, createServer } from "vite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import composeTs, { type ComposeTsOptions, type PictureToMake } from "../plugin/index.js";
// @ts-expect-error plain JS module
import { createPictureHints, readSrcSet } from "../plugin/pictures/picture-hints.js";
// @ts-expect-error plain JS module
import { readPictureInfo } from "../plugin/pictures/picture-info.js";
import { buildFixture, type BuiltSite } from "./build-support.ts";
import { gif, heif, jpeg, png, vp8x, vp8, webp } from "./image-fixtures/pictures.ts";

let root: string;
const put = async (name: string, content: Blob | string | Uint8Array) => {
  await writeFile(join(root, name), content instanceof Blob ? new Uint8Array(await content.arrayBuffer()) : content);
  return join(root, name);
};
/** A picture that is as heavy as one from a camera. Nothing reads what comes after its end. */
const heavy = async (picture: Blob, bytes: number) => new Uint8Array(await new Blob([picture, new Uint8Array(bytes)]).arrayBuffer());

beforeAll(async () => {
  root = await mkdtemp(join(import.meta.dirname, "fixture/.pictures-"));
  await cp(join(import.meta.dirname, "fixture/api/index.html"), join(root, "index.html"));
  await cp(join(import.meta.dirname, "fixture/rest/src/pages/404.ts"), join(root, "src/pages/404.ts"), { recursive: true });
  await put("src/main.ts", 'import { createApp } from "compose-typescript";\nexport default createApp({ pages: import.meta.glob("./pages/**/*.ts"), i18n: { locales: ["en", "id"] } });\n');
  await put("src/hills in may.jpg", await heavy(jpeg({ width: 1000, height: 500 }), 5000));
  await put("src/logo.svg", '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 24"/>');
  await put("src/pages/index.ts", `import { Image } from "compose-typescript";
import hills from "../hills in may.jpg?picture";
import logo from "../logo.svg?picture";

const HomePage = () => {
  Image({ ...hills, contentDescription: "Hills" });
  Image({ ...hills, contentDescription: "Small", sizes: "200px" });
  Image({ ...logo, contentDescription: "Logo" });
};
export default HomePage;
`);
}, 60_000);
afterAll(() => rm(root, { recursive: true, force: true }));

const fake = (picture: PictureToMake): Uint8Array => {
  const { width, height, format } = picture;
  const kinds: Record<string, () => Blob> = { webp: () => webp(vp8x(0, width, height), vp8(width, height)), avif: () => heif({ brand: "avif", compatible: ["mif1"], width, height }), jpeg: () => jpeg({ width, height }), png: () => png({ width, height }) };
  const made = kinds[format]() as Blob & { bytes(): Promise<Uint8Array> };
  return made.bytes() as never;
};
const imagesOf = (html: string) => [...html.matchAll(/<(?:source|img)\b[^>]*>/g)].map(([tag]) => Object.fromEntries([...tag.matchAll(/\s([\w-]+)="([^"]*)"/g)].map(([, name, value]) => [name, value])));

describe("the size of a file", () => {
  it("is that of the picture on the screen", async () => {
    const sizeOf = async (name: string, content: Blob | string) => {
      const info = await readPictureInfo(await put(name, content));
      return info && [info.type, info.width, info.height];
    };
    expect(await sizeOf("a.jpg", jpeg({ width: 40, height: 30, orientation: 6 }))).toEqual(["jpeg", 30, 40]);
    expect(await sizeOf("a.png", png({ width: 7, height: 9 }))).toEqual(["png", 7, 9]);
    expect(await sizeOf("a.gif", gif({ width: 5, height: 6 }))).toEqual(["gif", 5, 6]);
    // The name does not count.
    expect(await sizeOf("b.jpg", png({ width: 7, height: 9 }))).toEqual(["png", 7, 9]);
    expect(await sizeOf("c.jpg", "not a picture at all")).toBeNull();
    for (const [svg, size] of [['<?xml version="1.0"?><!-- a > b --><svg width="10px" height="20">', [10, 20]], ['<svg viewBox="0 0 48 24" width="96">', [96, 48]], ["<svg viewBox='0,0,10.4,20'>", [10, 20]], ['<svg width="100%" viewBox="0 0 3 4">', [3, 4]]] as const) {
      expect(await sizeOf("a.svg", svg), svg).toEqual(["svg", ...size]);
    }
    expect(await sizeOf("a.svg", '<svg width="100%">')).toBeNull();
  });
});

describe("import ... from \"./hills.jpg?picture\"", () => {
  const build = async (options: ComposeTsOptions, use: (site: BuiltSite) => Promise<void>) => {
    const site = await buildFixture(root, options, { base: "/shop/" });
    try {
      await use(site);
    } finally {
      await site.dispose();
    }
  };

  it("fills in the width and height without an encoder", async () => {
    await build({}, async (site) => {
      const images = imagesOf(await site.read("index.html"));
      expect(images).toHaveLength(3);
      expect(images[0]).toMatchObject({ width: "1000", height: "500", alt: "Hills" });
      expect(images[0].src).toMatch(/^\/shop\/assets\/.*\.jpg$/);
      expect(images[2]).toMatchObject({ width: "48", height: "24" });
      expect(Object.keys(images[0])).not.toContain("srcset");
      expect((await readFile(join(site.dir, "dist", decodeURI(images[0].src.slice("/shop/".length))))).length).toBeGreaterThan(5000);
    });
  }, 60_000);

  it("has the pictures of an encoder in every size and format, the same in the HTML and in the browser", async () => {
    const encode = vi.fn(fake);
    const options = { pictures: { encode, widths: [400, 800, 2000] } };
    await build(options, async (site) => {
      const html = await site.read("index.html");
      const [avif, modern, fallback, smallAvif] = imagesOf(html);
      expect([avif.type, modern.type]).toEqual(["image/avif", "image/webp"]);
      const listed = readSrcSet(modern.srcset);
      expect(listed.map(({ size }: { size: string }) => size)).toEqual(["400w", "800w", "1000w"]);
      for (const { address, size } of listed) {
        expect(address).toMatch(/^\/shop\/assets\/hills-in-may-\d+-[\w-]+\.webp$/);
        expect(await readPictureInfo(join(site.dir, "dist", address.slice("/shop/".length)))).toMatchObject({ type: "webp", width: parseInt(size, 10), height: parseInt(size, 10) / 2 });
      }
      expect([avif.sizes, fallback.width, fallback.height]).toEqual(["(min-width: 1000px) 1000px, 100vw", "1000", "500"]);
      expect(smallAvif.sizes).toBe("200px");
      const code = (await Promise.all((await readdir(join(site.dir, "dist/assets"))).filter((name) => name.endsWith(".js")).map((name) => site.read(`assets/${name}`)))).join("");
      for (const { address } of listed) expect(code).toContain(address);
      expect(await site.read("id/index.html")).toContain(modern.srcset);
    });
    // Once for each, although the app is bundled twice. A drawing and the original stay as they are.
    expect(encode.mock.calls.map(([{ width, height, format }]) => `${format} ${width} ${height}`).sort()).toEqual(["avif 1000 500", "avif 400 200", "avif 800 400", "webp 1000 500", "webp 400 200", "webp 800 400"]);
    await build(options, async (site) => expect(await site.read("index.html")).toContain("image/webp"));
    expect(encode).toHaveBeenCalledTimes(6);
  }, 60_000);

  it("makes the original smaller too, when it is larger than any of them", async () => {
    await build({ pictures: { encode: (picture) => fake(picture), widths: [400], formats: ["webp"] } }, async (site) => {
      const [, fallback] = imagesOf(await site.read("index.html"));
      expect(await readPictureInfo(join(site.dir, "dist", fallback.src.slice("/shop/".length)))).toMatchObject({ type: "jpeg", width: 400 });
      // The room on the page stays that of the original.
      expect(fallback.width).toBe("1000");
    });
  }, 60_000);

  it("stops the build when the encoder gives something else", async () => {
    const cases: [(picture: PictureToMake) => unknown, string][] = [
      [() => "text", "has to give back the bytes of a picture"], [(p) => fake({ ...p, width: 3, height: 3 }), "gave a webp with a width of 3"], [(p) => fake({ ...p, format: "png" }), "gave a png"], [() => { throw new Error("no memory"); }, "failed: no memory"],
    ];
    for (const [encode, words] of cases) await expect(buildFixture(root, { pictures: { encode: encode as never, formats: ["webp"], widths: [400] } }), words).rejects.toThrow(words);
  }, 60_000);

  it("refuses options that cannot work", () => {
    expect(() => composeTs({ pictures: {} as never })).toThrow("pictures needs encode");
    expect(() => composeTs({ pictures: { encode: fake, widths: [0] } })).toThrow("whole numbers above 0");
    expect(() => composeTs({ pictures: { encode: fake, formats: ["jxl" as never] } })).toThrow('formats has to be a list of "avif" and "webp"');
  });

  it("gives the original while developing, without waiting for an encoder", async () => {
    const encode = vi.fn(fake);
    const server = await createServer({ root, configFile: false, logLevel: "silent", plugins: [composeTs({ pictures: { encode } })], server: { port: 0, host: "127.0.0.1", ws: false }, optimizeDeps: { noDiscovery: true } });
    try {
      await server.listen();
      const origin = `http://127.0.0.1:${(server.httpServer!.address() as { port: number }).port}`;
      const page = await (await fetch(`${origin}/src/pages/index.ts`)).text();
      const address = /from "([^"]*hills[^"]*)"/.exec(page)![1];
      const answer = await fetch(origin + address, { headers: { "sec-fetch-dest": "script" } });
      expect(answer.headers.get("content-type")).toContain("javascript");
      expect(await answer.text()).toMatch(/width: 1000, height: 500 \}/);
      const { default: hills } = await server.ssrLoadModule("/src/hills in may.jpg?picture");
      expect(hills).toEqual({ src: expect.stringContaining("hills"), width: 1000, height: 500 });
      expect((await fetch(origin + encodeURI(decodeURI(hills.src)))).headers.get("content-type")).toBe("image/jpeg");
      expect(encode).not.toHaveBeenCalled();
    } finally {
      await server.close();
    }
  }, 60_000);
});

describe("hints about pictures", () => {
  const linesFor = async (html: string, isComplete = true) => {
    const hints = createPictureHints({ outDir: root, base: "/shop/", isComplete });
    await hints.look("/", html);
    await hints.look("/about", html);
    return hints.lines();
  };
  beforeAll(async () => {
    await put("big.jpg", await heavy(jpeg({ width: 6000, height: 4000 }), 4_200_000));
    await put("fine 400.jpg", jpeg({ width: 400, height: 200 }));
    await put("middle.png", await heavy(png({ width: 1700, height: 850 }), 300_000));
  });

  it("name a picture that is far too large, and what is enough", async () => {
    expect(await linesFor('<img src="/shop/big.jpg" width="800" height="533">')).toEqual(["  / and 1 more: big.jpg has 4.2 MB and is 6000 × 4000, but no more than 800 wide on the page. 1600 is enough, also for sharp screens."]);
    expect(await linesFor('<img src="/shop/big.jpg">')).toEqual(["  / and 1 more: big.jpg has 4.2 MB and is 6000 × 4000. Make it smaller, or offer smaller ones with srcSet."]);
  });

  it("say nothing about what is fine, or from elsewhere", async () => {
    const fine = ['<img src="/shop/middle.png" width="800">', '<img src="/shop/fine%20400.jpg" width="50">', '<img src="https://cdn.test/a.jpg" width="1">', '<img src="//cdn.test/a.jpg">', '<img src="data:image/png;base64,AA" width="1">', '<img src="/shop/gone.jpg">',
      '<picture><source srcset="/shop/fine%20400.jpg 400w" sizes="100vw"><img src="/shop/big.jpg" width="100"></picture>', '<video><source src="/shop/big.jpg"></video>', '<img src="/shop/%.jpg" width="1">'];
    for (const html of fine) expect(await linesFor(html), html).toEqual([]);
  });

  it("check srcSet against the files", async () => {
    const [img, words] = [(srcSet: string, more = ' sizes="100vw"') => linesFor(`<img src="/shop/big.jpg" srcset="${srcSet}"${more}>`), (text: string) => [expect.stringContaining(text)]];
    expect(await img("/shop/fine%20400.jpg 400w, /shop/big.jpg 6000w")).toEqual([]);
    expect(await img("/shop/fine%20400.jpg, /shop/big.jpg 2x", "")).toEqual([]);
    expect(await img("/shop/fine%20400.jpg 800w")).toEqual(words("fine 400.jpg is 400 wide, and srcSet says 800w."));
    expect(await img("/shop/fine%20400.jpg 400w", "")).toEqual(words("needs sizes"));
    expect(await img("/shop/fine%20400.jpg 400w, /shop/big.jpg 2x")).toEqual(words("Browsers want one of them"));
    expect(await img("/shop/fine%20400.jpg 400px")).toEqual(words('srcSet says "400px"'));
    expect(await img("/shop/gone.jpg 400w")).toEqual(words("srcSet names /shop/gone.jpg, which is not in the build."));
    expect(await linesFor('<img src="/shop/big.jpg" srcset="/shop/gone.jpg 400w" sizes="100vw">', false)).toEqual([]);
  });

  it("are part of a build", async () => {
    const logger = createLogger("silent");
    const warn = vi.spyOn(logger, "warn");
    await put("src/pages/large.ts", 'import { Image } from "compose-typescript";\nimport big from "../../big.jpg";\nexport default () => Image({ src: big, contentDescription: "", width: 300, height: 200 });\n');
    try {
      await (await buildFixture(root, {}, { customLogger: logger })).dispose();
    } finally {
      await rm(join(root, "src/pages/large.ts"));
    }
    expect(warn.mock.calls.flat().filter((line) => typeof line === "string" && line.includes("wide on the page"))).toEqual([expect.stringMatching(/^ {2}\/large and 1 more: assets\/big-[\w-]+\.jpg has 4\.2 MB and is 6000 × 4000, but no more than 300 wide on the page\. 600 is enough/)]);
  }, 60_000);
});
