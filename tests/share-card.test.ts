// @vitest-environment node
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { createServer } from "vite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import composeTs from "../plugin/index.js";
import { createCardStore } from "../src/app/share-image-answer.ts";
import { BasicText, Column, Modifier } from "../src/framework.ts";
import { renderShareImage } from "../src/share-image/index.ts";
import { readPng } from "../src/share-image/picture/packed-png.ts";
import { buildFixture, fixture, type BuiltSite } from "./build-support.ts";

const FILES: Record<string, string> = {
  "src/main.ts": `import { createApp } from "compose-typescript";
export default createApp({ pages: import.meta.glob("./pages/**/*.ts"), site: { name: "Shop", url: "https://shop.test", image: "/usual.png" } });
`,
  "src/server.ts": `import { createServer, middleware, requestValueOf } from "compose-typescript/server";
export const Who = requestValueOf(() => "nobody");
export const calls: string[] = [];
export default createServer({ middleware: [
  middleware(async ({ cookies, set }, next) => { set(Who, cookies.get("user") ?? "nobody"); return next(); }),
  { on: ["/secret"], run: async ({ cookies }, next) => (cookies.get("user") ? next() : new Response("Who are you?", { status: 401 })) },
] });
`,
  "src/card.ts": `import { BasicText, Column, Image, Modifier } from "compose-typescript";
import photo from "./photo.png";
export const Card = (title: string, hasPhoto = false) => Column({ modifier: Modifier.fillMaxSize().padding(60).background("#123456") }, () => {
  BasicText(title, { modifier: Modifier.css({ "font-size": "80px", color: "#ffffff" }) });
  if (hasPhoto) Image({ src: photo, contentDescription: "", modifier: Modifier.size(200) });
});
`,
  "src/pages/404.ts": 'import { BasicText } from "compose-typescript";\nexport default () => BasicText("Nothing");\n',
  "src/pages/index.ts": `import { BasicText } from "compose-typescript";
import { shareCard } from "compose-typescript/share-image";
import { Card } from "../card.ts";
export const meta = { title: "Home" };
export const shareImage = shareCard(() => Card("ONLY-IN-THE-CARD", true));
export default () => BasicText("Welcome");
`,
  "src/pages/plain.ts": 'import { BasicText } from "compose-typescript";\nexport const meta = { title: "Plain" };\nexport default () => BasicText("Plain");\n',
  "src/pages/bad.ts": `import { BasicText } from "compose-typescript";
import { shareCard } from "compose-typescript/share-image";
import { Card } from "../card.ts";
export const shareImage = shareCard(() => Card("Hello 🎉"));
export default () => BasicText("Bad");
`,
  "src/pages/secret.ts": `import { BasicText } from "compose-typescript";
import { shareCard } from "compose-typescript/share-image";
import { Card } from "../card.ts";
export const rendering = "server";
export const shareImage = shareCard(() => Card("Secret"));
export default () => BasicText("Secret");
`,
  "src/pages/item/[id].ts": `import { BasicText, notFound, type LoadContext, type ServerLoadContext, type PageProps } from "compose-typescript";
import { shareCard } from "compose-typescript/share-image";
import { Card } from "../../card.ts";
import { Who } from "../../server.ts";
export const rendering = "server";
export const load = ({ params, request, get }: ServerLoadContext) => {
  if (params.id === "gone") notFound();
  (globalThis as any).loads = [...((globalThis as any).loads ?? []), [params.id, get(Who), request.url, request.headers.get("user-agent")]];
  return { name: params.id === "emoji" ? "🎉" : params.id, who: get(Who) };
};
export const meta = ({ data }: PageProps<typeof load>) => ({ title: data.name });
export const shareImage = shareCard<typeof load>(({ data }) => Card(data.name + " for " + data.who, data.name === "photo"), { width: 600, height: 315 });
export default ({ data }: PageProps<typeof load>) => BasicText(data.name);
`,
};

let root: string;
let site: BuiltSite;
const said: string[] = [];
beforeAll(async () => {
  root = await mkdtemp(join(import.meta.dirname, "fixture/.cards-"));
  await cp(fixture("api/index.html"), join(root, "index.html"));
  await cp(join(import.meta.dirname, "image-fixtures/scene.png"), join(root, "src/photo.png"), { recursive: true });
  for (const [name, text] of Object.entries(FILES)) {
    await mkdir(join(root, name, ".."), { recursive: true });
    await writeFile(join(root, name), text);
  }
  const say = (text: string) => void said.push(text);
  site = await buildFixture(root, {}, { build: { assetsInlineLimit: 0 }, customLogger: { info: say, warn: say, warnOnce: say, error: say, clearScreen: () => {}, hasErrorLogged: () => false, hasWarned: false } });
}, 60_000);
afterAll(async () => {
  await site?.dispose();
  await rm(root, { recursive: true, force: true });
});
const tag = (html: string, name: string) => new RegExp(`<meta (?:property|name)="${name}" content="([^"]*)"`).exec(html)?.[1];

describe("the card of an exported page", () => {
  it("is a file with a hash in its name, and named in the head with a full address and its size", async () => {
    const html = await site.read("index.html");
    const address = tag(html, "og:image")!;
    expect(address).toMatch(/^https:\/\/shop\.test\/assets\/share-image-[0-9a-f]{8}\.png$/);
    expect(["og:image:width", "og:image:height", "og:image:alt", "twitter:card"].map((name) => tag(html, name))).toEqual(["1200", "630", "Home", "summary_large_image"]);
    const { data, width, height } = readPng(new Uint8Array(await readFile(join(site.dir, "dist", new URL(address).pathname))));
    expect([width, height, ...data.subarray(0, 3)]).toEqual([1200, 630, 0x12, 0x34, 0x56]);
    // The photo below the title, and the title in the default font.
    const colors = new Set(Array.from({ length: 1200 * 630 }, (_, i) => data.subarray(i * 4, i * 4 + 3).join()));
    expect(colors.has("255,255,255")).toBe(true);
    expect(colors.size).toBeGreaterThan(500);
  });

  it("does not get into the browser, and a page without one keeps the picture of the site", async () => {
    for (const name of await readdir(join(site.dir, "dist/assets"))) if (name.endsWith(".js")) expect(await readFile(join(site.dir, "dist/assets", name), "utf8"), name).not.toMatch(/ONLY-IN-THE-CARD|CannotDraw|Share image:/);
    const plain = await site.read("plain/index.html");
    expect([tag(plain, "og:image"), tag(plain, "og:image:width")]).toEqual(["https://shop.test/usual.png", undefined]);
  });

  it("is left out when it cannot be drawn, with a warning that names the page and the letter", async () => {
    expect(tag(await site.read("bad/index.html"), "og:image")).toBe("https://shop.test/usual.png");
    const text = said.join("\n");
    expect(text).toContain("A SHARE IMAGE IS MISSING");
    expect(text).toMatch(/\/bad: .*🎉.*Hello/);
  });
});

describe("the card of a page that is made per request", () => {
  type Handler = (request: Request, from?: object) => Promise<Response>;
  let handler: Handler;
  const loads = () => ((globalThis as any).loads ?? []) as string[][];
  const get = (path: string, headers = {}) => handler(new Request(`https://evil.test${path}`, { headers }), { readFile: async (address: string) => new Uint8Array(await readFile(join(site.dir, "dist", address))) });
  const addressOn = async (path: string, headers = {}) => new URL(tag(await (await get(path, headers)).text(), "og:image")!);
  beforeAll(async () => { ({ handler } = await import(/* @vite-ignore */ pathToFileURL(join(site.dir, "dist-server/handler.mjs")).href)); });

  it("is drawn when somebody asks, once, and nobody's name gets into it", async () => {
    const address = await addressOn("/item/photo", { cookie: "user=Ana" });
    expect(address.origin + address.pathname).toBe("https://shop.test/item/photo/share-image.png");
    const before = loads().length;
    const answers = await Promise.all([1, 2, 3].map((n) => get(address.pathname + address.search, { cookie: "user=Ana", "user-agent": `bot ${n}` })));
    expect(answers.map(({ status, headers }) => [status, headers.get("content-type"), headers.get("cache-control"), headers.get("set-cookie")])).toEqual(Array(3).fill([200, "image/png", "public, max-age=3600", null]));
    const { width, height } = readPng(new Uint8Array(await answers[0].arrayBuffer()));
    expect([width, height]).toEqual([600, 315]);
    expect(loads().slice(before)).toEqual([["photo", "nobody", "https://shop.test/item/photo", null]]);
  }, 30_000);

  it("draws nothing for an address that this server has not made", async () => {
    const address = await addressOn("/item/one");
    const before = loads().length;
    for (const path of ["/item/two/share-image.png", `/item/two/share-image.png${address.search}`, `/item/one/share-image.png${address.search}x`, `/item/%6fne2/share-image.png${address.search}`, `/share-image.png${address.search}`, `/plain/share-image.png${address.search}`]) {
      expect((await get(path)).status, path).toBe(404);
    }
    expect((await handler(new Request(`https://shop.test/item/one/share-image.png${address.search}`, { method: "POST" }))).status).toBe(405);
    expect(loads().length).toBe(before);
    // Whatever else is added changes nothing about what is drawn.
    for (let i = 0; i < 5; i++) expect((await get(`${address.pathname}${address.search}&n=${i}`)).status).toBe(200);
    expect(loads().length).toBe(before + 1);
  }, 30_000);

  it("stays behind the middleware of its page, and falls back to the picture of the site", async () => {
    const address = await addressOn("/secret", { cookie: "user=Ana" });
    expect((await get(address.pathname + address.search, { cookie: "user=Ana" })).status).toBe(401);
    const emoji = await addressOn("/item/emoji");
    const answer = await get(emoji.pathname + emoji.search);
    expect([answer.status, answer.headers.get("location")]).toEqual([302, "/usual.png"]);
    const files = await readFile(join(site.dir, "dist-server/files.mjs"), "utf8");
    expect(files).toMatch(/"shareKey":"[0-9a-f]{64}"/);
    // The photo is only on cards, so it is not public, and the server has it all the same.
    expect((await readdir(join(site.dir, "dist/assets"))).filter((name) => name.startsWith("photo"))).toEqual([]);
    expect(await readFile(join(site.dir, "dist-server/card-files.mjs"), "utf8")).toMatch(/"\/assets\/photo-[\w-]+\.png":"iVBOR/);
  }, 30_000);
});

describe("how much a server draws", () => {
  it("has an end, whatever is asked for", async () => {
    let now = 0;
    const keep = createCardStore(() => now);
    let drawn = 0;
    const draw = async () => new Uint8Array(++drawn && 10);
    const ask = (path: string) => keep(path, draw).then(() => "drawn", () => "busy");
    const atOnce = await Promise.all(Array.from({ length: 30 }, (_, i) => ask(`/${i}`)));
    expect(atOnce.filter((answer) => answer === "drawn")).toHaveLength(8);
    for (let i = 100; i < 300; i++) await ask(`/${i}`);
    expect(drawn).toBe(60);
    expect(await ask("/0")).toBe("drawn");
    expect(drawn).toBe(60);
    now = 61_000;
    expect(await ask("/new")).toBe("drawn");
    now = 3_700_000;
    await ask("/0");
    expect(drawn).toBe(62);
  });

  it("forgets the oldest", async () => {
    let now = 0;
    const keep = createCardStore(() => now);
    let drawn = 0;
    const ask = (path: string) => { now += 1_100; return keep(path, async () => new Uint8Array(++drawn && 1_000_000)); };
    for (let i = 0; i < 31; i++) await ask(`/${i}`);
    await ask("/30");
    expect(drawn).toBe(31);
    await ask("/0");
    expect(drawn).toBe(32);
  });
});

describe("the default font", () => {
  const words = (family: string, text: string) => renderShareImage(() => Column({ modifier: Modifier.css({ "font-family": family, "font-size": "40px" }) }, () => BasicText(text)), { width: 300, height: 80 }).then(() => "drawn", (error: Error) => error.message);
  it("stands for the font of a device, and for no other", async () => {
    expect(await words("system-ui, sans-serif", "Crème brûlée, Łódź")).toBe("drawn");
    expect(await words("Inter, sans-serif", "Hello")).toBe("drawn");
    expect(await words("Georgia, serif", "Hello")).toMatch(/there is no font file for Georgia, serif/);
    expect(await words("sans-serif", "مرحبا")).toMatch(/Arabic/);
  });
});

describe("while developing", () => {
  it("the card can be looked at, and says what is wrong with it", async () => {
    const server = await createServer({ root, configFile: false, logLevel: "silent", server: { port: 5871, strictPort: false }, plugins: [composeTs({ devPanel: false })] });
    try {
      await server.listen();
      const at = server.resolvedUrls!.local[0].slice(0, -1);
      const good = await fetch(`${at}/share-image.png`);
      expect([good.status, good.headers.get("content-type")]).toEqual([200, "image/png"]);
      expect(readPng(new Uint8Array(await good.arrayBuffer())).width).toBe(1200);
      const bad = await fetch(`${at}/bad/share-image.png`);
      expect(bad.status).toBe(500);
      expect(await bad.text()).toMatch(/pages\/bad\.ts[\s\S]*🎉/);
      expect((await fetch(`${at}/plain/share-image.png`)).status).toBe(404);
      expect((await fetch(`${at}/item/any/share-image.png`)).status).toBe(200);
    } finally {
      await server.close();
    }
  }, 40_000);
});
