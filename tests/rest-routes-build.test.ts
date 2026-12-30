// @vitest-environment node
import { cp, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { createServer as createHttpServer, type RequestListener } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build, createServer as createDevServer, type ViteDevServer } from "vite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import composeTs from "../plugin/index.js";
import { buildFixture, fixture, type BuiltSite } from "./build-support.ts";
import { createWorkerScope } from "./worker-scope.ts";

type Handler = (request: Request) => Promise<Response>;
const headingOf = (html: string) => /<h1[^>]*>([^<]*)/.exec(html)?.[1];
const load = (file: string) => import(/* @vite-ignore */ pathToFileURL(file).href);

describe("routes for the rest of an address in a build with a folder and two languages", () => {
  let site: BuiltSite;
  let handler: Handler;
  beforeAll(async () => {
    site = await buildFixture(fixture("rest"), {
      bundleReport: true, pwa: { name: "Rest", icons: ["/icon-192.png"], rules: { "/api/files/**": "network-first" } } as never,
    }, { base: "/shop/" });
    ({ handler } = await load(join(site.dir, "dist-server/handler.mjs")));
  }, 60_000);
  afterAll(() => site?.dispose());
  const ask = (path: string) => handler(new Request(`https://rest.test/shop${path}`));

  it("exports a file for every address that staticPaths() names", async () => {
    const pages = (await readdir(join(site.dir, "dist"), { recursive: true })).filter((name) => name.includes("docs") && name.endsWith("index.html")).map((name) => name.replace(/\/?index\.html$/, "")).sort();
    expect(pages).toEqual(["", "id/"].flatMap((l) => ["docs", "docs/guides/deep/er", "docs/guides/first steps", "docs/intro", "docs/pinned"].map((name) => l + name)).sort());
    const html = await site.read("id/docs/guides/first steps/index.html");
    expect([headingOf(html), /<title>([^<]*)/.exec(html)?.[1]]).toEqual(["First steps (id)", "First steps (id)"]);
    expect(html).toContain('<link rel="canonical" href="https://rest.test/shop/id/docs/guides/first%20steps" data-k-head>');
    expect(html).toContain('hreflang="en" href="https://rest.test/shop/docs/guides/first%20steps"');
    expect(JSON.parse(await site.read("id/docs/guides/first steps/data.json"))).toEqual({ status: 200, data: { title: "First steps (id)" } });
  });

  it("makes the others per request, and gives their data", async () => {
    const answer = await ask("/id/files/2026/may/a%25b.txt");
    const html = await answer.text();
    expect([answer.status, headingOf(html), html.includes("3 parts, route /files/[...path]")]).toEqual([200, "File 2026/may/a%b.txt", true]);
    expect(await (await ask("/files/a/b/data.json")).json()).toMatchObject({ status: 200, data: { parts: 2 } });
    expect((await ask("/files")).status).toBe(404);
    expect(headingOf(await (await ask("/files/a%2Fb")).text())).toBe("Nothing here");
    expect((await ask("/files/secret/a")).status).toBe(403);
  });

  it("answers in src/api", async () => {
    expect(await (await ask("/api/files/a/b%20c")).json()).toEqual({ path: "a/b c" });
    expect(await (await ask("/api/files/latest")).json()).toBe("the latest");
    expect([(await ask("/api/files")).status, (await ask("/api/files/a%2Fb")).status, (await ask("/api/files/secret/x/y")).status]).toEqual([404, 404, 403]);
  });

  it("lists them all in the sitemap", async () => {
    const text = await (await ask("/sitemap.xml")).text();
    const urls = [...text.matchAll(/<loc>https:\/\/rest\.test\/shop([^<]*)/g)].map(([, url]) => url);
    expect(urls).toEqual(expect.arrayContaining(["/docs", "/docs/guides/deep/er", "/id/docs/guides/first%20steps", "/files/2026/may/a%25b.txt", "/id/files/2026/may/a%25b.txt"]));
    expect(new Set(urls).size).toBe(urls.length);
    expect(text).toMatch(/<loc>https:\/\/rest\.test\/shop\/id\/files\/2026\/may\/a%25b\.txt<\/loc><lastmod>2026-12-30<\/lastmod><xhtml:link rel="alternate" hreflang="en"/);
  });

  it("the service worker keeps visited pages of it, and not one next to it that is made per request", async () => {
    const worker = createWorkerScope();
    worker.online(async (request) => {
      const { pathname } = new URL(request.url);
      const name = decodeURIComponent(pathname.slice("/shop/".length));
      const file = await readFile(join(site.dir, "dist", /\.\w+$/.test(name) ? name : join(name, "index.html"))).catch(() => null);
      return file ? new Response(file) : handler(new Request(`https://rest.test${pathname}`));
    });
    worker.run(await site.read("sw.js"));
    await worker.dispatch("install");
    await worker.dispatch("activate");
    const open = async (path: string) => headingOf(await (await worker.ask(`/shop${path}`, { mode: "navigate" }))!.text());
    expect([await open("/id/docs/guides/deep/er"), await open("/docs/live"), await open("/files/a/b")]).toEqual(["Deeper (id)", "Live", "File a/b"]);
    worker.offline();
    expect(await open("/id/docs/guides/deep/er")).toBe("Deeper (id)");
    await expect(open("/docs/live")).rejects.toThrow();
    await expect(open("/files/a/b")).rejects.toThrow();
  });

  it("counts an address in the report for the page that has it", async () => {
    const { pages } = JSON.parse(await readFile(join(site.dir, "dist-report.json"), "utf8"));
    expect(pages["/docs/pinned"].address).toMatch(/^(\/id)?\/docs\/pinned$/);
    expect(pages["/docs/[...slug]"].address).toMatch(/docs\/(intro|guides)/);
  });
});

describe("the dev server", () => {
  let server: ViteDevServer;
  let origin: string;
  beforeAll(async () => {
    server = await createDevServer({ root: fixture("rest"), base: "/shop/", configFile: false, logLevel: "silent", plugins: [composeTs()], server: { port: 0, host: "127.0.0.1", ws: false }, optimizeDeps: { noDiscovery: true } });
    await server.listen();
    origin = `http://127.0.0.1:${(server.httpServer!.address() as AddressInfo).port}/shop`;
  }, 60_000);
  afterAll(() => server?.close());

  it("knows them as well", async () => {
    const page = await fetch(`${origin}/id/files/a/b%20c`, { headers: { accept: "text/html" } });
    expect([page.status, headingOf(await page.text())]).toEqual([200, "File a/b c"]);
    expect((await fetch(`${origin}/files/a%2Fb`, { headers: { accept: "text/html" } })).status).toBe(404);
    expect(await (await fetch(`${origin}/api/files/a/b`)).json()).toEqual({ path: "a/b" });
    const data = (path: string) => fetch(`${origin}/__compose-typescript/data?path=${encodeURIComponent(path)}`).then((r) => r.json());
    expect(await data("/id/docs/guides/first%20steps")).toMatchObject({ status: 200, data: { title: "First steps (id)" } });
    expect(await data("/docs/guides/nothing")).toMatchObject({ status: 404 });
    const network = await fetch(`${origin}/__compose-typescript/network`, { method: "POST", headers: { "content-type": "application/json" }, body: '{"api":true}' });
    const { api, requests } = (await network.json()) as { api: { pattern: string }[]; requests: { path: string; file: string }[] };
    expect(api.map(({ pattern }) => pattern).sort()).toEqual(["/api/files/[...path]", "/api/files/latest"]);
    expect(requests.find(({ path }) => path === "/api/files/a/b")?.file).toBe("src/api/files/[...path].ts");
  }, 30_000);
});

describe("a page for every address nobody else has", () => {
  let root: string;
  beforeAll(async () => {
    root = await mkdtemp(join(import.meta.dirname, "fixture/.rest-"));
    await cp(fixture("rest"), root, { recursive: true });
    await writeFile(join(root, "src/pages/[...all].ts"), 'import { Text } from "compose-typescript/ui";\nexport const rendering = "server";\nconst AllPage = ({ params }: { params: Record<string, string> }) => Text(`All ${params.all}`, { as: "h1" });\nexport default AllPage;\n');
  }, 60_000);
  afterAll(() => rm(root, { recursive: true, force: true }));

  it("leaves files of the public folder and the page about missing pages alone", async () => {
    const server = await createDevServer({ root, configFile: false, logLevel: "silent", plugins: [composeTs()], server: { port: 0, host: "127.0.0.1", ws: false }, optimizeDeps: { noDiscovery: true } });
    try {
      await server.listen();
      const ask = (path: string) => fetch(`http://127.0.0.1:${(server.httpServer!.address() as AddressInfo).port}${path}`, { headers: { accept: "text/html" } });
      expect(headingOf(await (await ask("/a/b")).text())).toBe("All a/b");
      expect((await ask("/icon-192.png")).headers.get("content-type")).toBe("image/png");
      expect((await ask("/404")).status).toBe(404);
    } finally {
      await server.close();
    }
  }, 60_000);

  it.each(["vercel", "netlify", "cloudflare"] as const)("works in what %s runs", async (deployTo) => {
    await build({ root, configFile: false, logLevel: "silent", plugins: [composeTs({ deployTo })], build: { emptyOutDir: true } });
    let ask: (path: string) => Promise<Response>;
    let close = () => {};
    if (deployTo === "vercel") {
      const { default: run } = (await load(join(root, ".vercel/output/functions/_page.func/vercel.mjs"))) as { default: RequestListener };
      const server = createHttpServer(run).listen(0, "127.0.0.1");
      await new Promise((done) => server.once("listening", done));
      close = () => server.close();
      ask = (path) => fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`);
      expect((await stat(join(root, ".vercel/output/static/docs/guides/deep/er/index.html"))).isFile()).toBe(true);
    } else {
      const { default: run } = await load(join(root, deployTo === "netlify" ? ".netlify/v1/functions/compose-typescript.mjs" : "dist-server/worker.mjs"));
      ask = (path) => (deployTo === "netlify" ? run(new Request(`https://rest.test${path}`), {}) : run.fetch(new Request(`https://rest.test${path}`)));
    }
    try {
      const headings = await Promise.all(["/files/a/b%20c", "/id/x/y/z", "/a%2Fb"].map(async (path) => headingOf(await (await ask(path)).text())));
      expect(headings).toEqual(["File a/b c", "All x/y/z", "Nothing here"]);
      expect(await (await ask("/api/files/a/b")).json()).toEqual({ path: "a/b" });
      expect(await readFile(join(root, "dist/404.html"), "utf8")).toContain("Nothing here");
    } finally {
      close();
    }
  }, 60_000);
});
