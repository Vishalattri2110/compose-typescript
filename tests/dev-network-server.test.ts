// @vitest-environment node
import { cp, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer as createHttpServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { createLogger, createServer, type ViteDevServer } from "vite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { ServerRequest } from "../src/dev/network/server-requests.ts";
import composeTs, { type ComposeTsOptions } from "../plugin/index.js";
import { fixture } from "./build-support.ts";

const page = (upstream: string) => `import { Column, type PageProps, type ServerLoadContext } from "compose-typescript";
import { configureLog } from "compose-typescript/log";
import { Text } from "compose-typescript/ui";
configureLog({ redact: ["nik"] });
export const rendering = "server";
const ask = async (path: string) => (await fetch("${upstream}" + path, { headers: { Authorization: "Bearer upstream-secret", "X-Plain": "seen" } })).json();
export const load = async ({ cookies, request }: ServerLoadContext) => {
  const posts = await ask("/posts?api_key=query-secret");
  const weather = await ask("/weather");
  await Promise.all([ask("/same"), ask("/same")]);
  return { posts, weather, cookie: String(cookies.get("name")), all: request.headers.get("cookie"), headers: [...request.headers.keys()].join() };
};
const NewsPage = ({ data }: PageProps<typeof load>) => { Text(\`posts \${data.posts.length}\`); Text(\`cookies \${data.all}\`); };
export default NewsPage;
`;
const ROUTE = `import { apiRoute } from "compose-typescript/server";
export default apiRoute({ get: ({ params, cookies }) => { cookies.set("id", "cookie-secret"); if (params.id === "9") throw new Error("the database is gone, password=pw-secret"); return { id: params.id, token: "answer-secret" }; }, put: () => 1 });
`;
const SECRETS = /(upstream|query|cookie|pw|answer|url|posted)-secret/;
interface Answer { start: string; version: number; requests: ServerRequest[]; api?: { pattern: string; methods: string[] }[] }

describe("the dev server and the tab Network", { timeout: 60_000 }, () => {
  let root: string;
  let server: ViteDevServer;
  let origin: string;
  let upstream: Server;
  const errors: string[] = [];
  const before = globalThis.fetch;
  const start = async (options?: ComposeTsOptions) => {
    const customLogger = { ...createLogger("silent"), error: (message: string) => void errors.push(message) };
    const started = await createServer({ root, configFile: false, customLogger, plugins: [composeTs(options)], server: { port: 0, host: "127.0.0.1", ws: false }, optimizeDeps: { noDiscovery: true } });
    await started.listen();
    return { started, at: `http://127.0.0.1:${(started.httpServer!.address() as AddressInfo).port}` };
  };
  const post = (question: object, headers: Record<string, string> = {}) =>
    fetch(`${origin}/__compose-typescript/network`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(question) });
  const notes = async (question: object = {}) => (await (await post(question)).json()) as Answer;
  /** The answer is out a moment before the notes about it are complete. */
  const latest = async (path: string) => vi.waitFor(async () => {
    const found = (await notes()).requests.findLast((request) => request.path.startsWith(path));
    expect(found?.ms).toEqual(expect.any(Number));
    return found!;
  });
  const html = { accept: "text/html" };
  const rules = (list: object[]) => encodeURIComponent(JSON.stringify(list));

  beforeAll(async () => {
    vi.stubEnv("VITEST", undefined); // with it, the plugin leaves hot reload out
    upstream = createHttpServer((req, res) => {
      res.setHeader("content-type", "application/json");
      setTimeout(() => res.end(JSON.stringify(req.url!.startsWith("/posts") ? [{ id: 1, secret: "answer-secret" }, { id: 2 }] : { mood: "good", nik: "answer-secret" })), 20);
    });
    await new Promise<void>((done) => upstream.listen(0, "127.0.0.1", done));
    root = await mkdtemp(join(import.meta.dirname, "fixture/.network-"));
    await cp(fixture("api"), root, { recursive: true, filter: (file) => !file.includes("node_modules") });
    await writeFile(join(root, "src/pages/news.ts"), page(`http://127.0.0.1:${(upstream.address() as AddressInfo).port}`));
    await mkdir(join(root, "src/api/things"));
    await writeFile(join(root, "src/api/things/[id].ts"), ROUTE);
    ({ started: server, at: origin } = await start());
  }, 30_000);
  afterAll(async () => {
    await server?.close();
    upstream?.close();
    vi.unstubAllEnvs();
    await rm(root, { recursive: true, force: true });
    expect(globalThis.fetch).toBe(before);
  });

  it("notes load() with what it fetched, how long it took, and the lines", async () => {
    await (await fetch(`${origin}/news?token=url-secret`, { headers: html })).text();
    const news = await latest("/news");
    expect(news).toMatchObject({ kind: "page", method: "GET", path: "/news?token=[covered]", page: "/news", status: 200, file: "pages/news.ts", error: null, pretended: null });
    expect(news.parts).toEqual([{ name: "load()", file: "pages/news.ts", ms: expect.any(Number), error: null, leaves: null }]);
    expect(news.ms!).toBeGreaterThanOrEqual(news.parts[0].ms!);
    const [posts] = news.fetches;
    expect(news.fetches.map(({ status }) => status)).toEqual([200, 200, 200, 200]);
    expect(posts).toMatchObject({ url: expect.stringMatching(/\/posts\?api_key=\[covered\]$/), headers: { authorization: "[covered]", "x-plain": "seen" }, answer: [{ id: 1, secret: "[covered]" }, { id: 2 }] });
    expect(posts.places.slice(0, 2).map(({ name }) => name)).toEqual([expect.stringMatching(/^src\/pages\/news\.ts:6:/), expect.stringMatching(/^src\/pages\/news\.ts:8:/)]);
  });

  it("finds requests that wait for nothing, and the same one twice", async () => {
    const { hints, fetches } = await latest("/news");
    expect(hints.map(({ kind, first, second }) => [kind, first, second])).toContainEqual(["waiting", 0, 1]);
    expect(hints.filter(({ kind }) => kind === "twice").map(({ first, second }) => [fetches[first].url, fetches[second].url].map((url) => new URL(url).pathname))).toEqual([["/same", "/same"]]);
  });

  it("notes routes of src/api and their errors", async () => {
    await fetch(`${origin}/api/things/7`, { headers: { referer: `${origin}/news?x=1` } });
    expect(await latest("/api/things/7")).toMatchObject({ kind: "api", status: 200, page: "/news", file: "src/api/things/[id].ts" });
    await fetch(`${origin}/api/things/9`);
    expect((await latest("/api/things/9")).error).toEqual({ message: "the database is gone, password=[covered]", place: expect.objectContaining({ name: expect.stringMatching(/^src\/api\/things\/\[id\]\.ts:2:/) }) });
    expect((await notes({ api: true })).api).toContainEqual({ pattern: "/api/things/[id]", file: "src/api/things/[id].ts", methods: ["GET", "PUT"] });
  });

  it("never sends a secret, and only what is new", async () => {
    const all = await (await post({})).text();
    expect(all).toContain("[covered]");
    expect(SECRETS.exec(all)).toBeNull();
    const { start: from, version, requests } = JSON.parse(all) as Answer;
    expect(requests.length).toBeGreaterThan(2);
    expect((await notes({ start: from, since: version })).requests).toEqual([]);
    // Another start of the server counts from the beginning.
    expect((await notes({ start: "other", since: version })).requests).toHaveLength(requests.length);
  });

  it("answers nobody but its own page", async () => {
    const { host } = new URL(origin);
    const refused: Record<string, string>[] = [
      { origin: "https://evil.test" }, { origin: "http://localhost:3000" }, { origin: "null" }, { "sec-fetch-site": "same-site" }, { "sec-fetch-site": "cross-site", origin: `http://${host}` }, { "sec-fetch-site": "none" },
    ];
    for (const headers of refused) {
      const response = await post({}, headers);
      expect([response.status, await response.text()], JSON.stringify(headers)).toEqual([403, ""]);
    }
    expect((await post({}, { origin: `http://${host}`, "sec-fetch-site": "same-origin" })).status).toBe(200);
    expect((await fetch(`${origin}/__compose-typescript/network`, { method: "POST", body: "{}" })).status).toBe(400);
    expect((await fetch(`${origin}/__compose-typescript/network`)).status).toBe(400);
  });

  describe("pretending", () => {
    const data = async (list: object[], headers: Record<string, string> = {}) => {
      const from = performance.now();
      const response = await fetch(`${origin}/__compose-typescript/data?path=/news`, { headers: { "x-compose-typescript-pretend": rules(list), ...headers } });
      return { status: response.status, body: (await response.json()) as { data?: { posts: unknown[]; headers: string } }, ms: performance.now() - from };
    };

    it("makes load() fail, slow, or give empty lists, and says nothing to the terminal", async () => {
      errors.length = 0;
      expect((await data([{ kind: "failed", address: "/news" }])).status).toBe(500);
      expect(errors).toEqual([]);
      expect((await latest("/news")).pretended).toBe("status 500");
      expect((await data([{ kind: "empty", address: null }])).body.data!.posts).toEqual([]);
      expect((await data([{ kind: "slow", address: null, ms: 300 }])).ms).toBeGreaterThan(300);
      const other = await data([{ kind: "failed", address: "/other" }]);
      expect([other.status, other.body.data!.posts.length]).toEqual([200, 2]);
      expect(other.body.data!.headers).not.toContain("pretend");
    });

    it("counts for one request only, and not for one that another website makes", async () => {
      expect((await data([])).status).toBe(200);
      for (const site of ["same-site", "cross-site"]) expect((await data([{ kind: "failed", address: null }], { "sec-fetch-site": site })).status, site).toBe(200);
      for (const wrong of ["%", "[]x", encodeURIComponent('[{"kind":"slow","address":null,"ms":-5}]')]) expect((await data([], { "x-compose-typescript-pretend": wrong })).status).toBe(200);
    });

    it("takes the rules of a whole page from the cookie, which the app never sees", async () => {
      const { port } = new URL(origin);
      const open = async (name: string) => (await fetch(`${origin}/news`, { headers: { ...html, cookie: `name=Ani; ${name}=${rules([{ kind: "empty", address: "/news" }])}` } })).text();
      const own = await open(`compose-typescript-pretend-${port}`);
      expect(own).toContain('<meta name="compose-typescript-pretended">');
      expect(own).toContain("posts 0");
      expect(own).toContain("cookies name=Ani<");
      // That of another dev server on this computer.
      const other = await open("compose-typescript-pretend-1");
      expect(other).toContain("posts 2");
      expect(other).toContain("cookies name=Ani<");
      expect(other).not.toContain("compose-typescript-pretended");
    });
  });

  it("does none of this without the panel", async () => {
    const { started, at } = await start({ devPanel: false });
    try {
      const response = await fetch(`${at}/__compose-typescript/data?path=/news`, { headers: { "x-compose-typescript-pretend": rules([{ kind: "failed", address: null }]) } });
      expect(response.status).toBe(200);
      expect((await fetch(`${at}/__compose-typescript/network`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).headers.get("content-type") ?? "").not.toContain("json");
    } finally {
      await started.close();
    }
  });
});
