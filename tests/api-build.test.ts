// @vitest-environment node
import { cp, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer as createDevServer, type ViteDevServer } from "vite";
import composeTs from "../plugin/index.js";
import { buildFixture, fixture, type BuiltSite } from "./build-support.ts";

describe("src/server.ts in a build", () => {
  let site: BuiltSite;
  let handler: (request: Request) => Promise<Response>;
  beforeAll(async () => {
    site = await buildFixture(fixture("api"), {}, { base: "/shop/" });
    ({ handler } = await import(/* @vite-ignore */ pathToFileURL(join(site.dir, "dist-server/handler.mjs")).href));
  }, 60_000);
  afterAll(() => site?.dispose());
  const ask = (path: string, init: RequestInit = {}) => handler(new Request(`https://shop.test/shop${path}`, init));

  it("shares what middleware found out with pages and routes", async () => {
    const signedIn = { headers: { cookie: "user=Ana" } };
    expect(await (await ask("/account", signedIn)).text()).toContain("Account of Ana</h1>");
    expect(await (await ask("/id/account/data.json", signedIn)).json()).toMatchObject({ data: { user: "Ana" } });
    expect(await (await ask("/api/me", signedIn)).json()).toEqual({ user: "Ana" });
    const refused = await ask("/id/account");
    expect([refused.status, refused.headers.get("location"), refused.headers.get("x-marked")]).toEqual([302, "/shop/id/sign-in", "yes"]);
  });

  it("answers at the addresses of the files in src/api", async () => {
    expect(await (await ask("/api/notes")).json()).toEqual(["first"]);
    const added = await ask("/api/notes", { method: "POST", body: '{"text":"second"}', headers: { "content-type": "application/json" } });
    expect([added.status, await added.json()]).toEqual([201, { count: 2 }]);
    expect((await ask("/api/notes/1", { method: "DELETE" })).status).toBe(204);
    expect((await ask("/api/nothing")).status).toBe(404);
  });

  it("puts nothing of it into the files for the browser", async () => {
    const names = (await readdir(join(site.dir, "dist"), { recursive: true })).filter((name) => /\.(js|html)$/.test(name));
    const code = (await Promise.all(names.map((name) => readFile(join(site.dir, "dist", name), "utf8")))).join("\n");
    expect(code).toContain("Account of");
    expect(code).not.toMatch(/password of the database|X-Marked|readFileSync|only runs on the server|\/api\/|sign-in/);
  });
});

/** With pages that are written for one test only. Inside the fixture folder, because "compose-typescript" is found from there. */
const buildWith = async (files: Record<string, string>) => {
  const root = await mkdtemp(join(import.meta.dirname, "fixture/.api-"));
  try {
    await cp(fixture("api"), root, { recursive: true, filter: (file) => !file.includes("node_modules") });
    for (const [file, code] of Object.entries(files)) await writeFile(join(root, "src", file), code);
    await (await buildFixture(root)).dispose();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
};
const PAGE = 'import { Text } from "compose-typescript/ui";\n';

describe("mistakes that would let people in", () => {
  it("middleware on a page that never reaches the server fails the build", async () => {
    const page = `${PAGE}const AccountPage = () => Text("a");\nexport default AccountPage;`;
    await expect(buildWith({ "pages/account/index.ts": page })).rejects.toThrow(/Middleware is on "\/account\/\*\*", which includes \/account\. That page is exported to a file/);
    await expect(buildWith({ "pages/account/index.ts": `export const rendering = "browser";\n${page}` })).rejects.toThrow(/includes \/account\. That page is made in the browser/);
  }, 60_000);

  it("code of the server in a composable fails the build, and names who uses it", async () => {
    const page = `${PAGE}import { VERSION } from "../server/session.ts";\nconst HomePage = () => Text(VERSION);\nexport default HomePage;`;
    await expect(buildWith({ "pages/index.ts": page })).rejects.toThrow(/src\/server\/session\.ts only runs on the server, but code for the browser uses it[\s\S]*src\/pages\/index\.ts/);
  }, 60_000);
});

describe("src/server.ts in the dev server", () => {
  let server: ViteDevServer;
  let origin: string;
  beforeAll(async () => {
    server = await createDevServer({ root: fixture("api"), configFile: false, logLevel: "silent", plugins: [composeTs()], server: { port: 0, host: "127.0.0.1", ws: false }, optimizeDeps: { noDiscovery: true } });
    await server.listen();
    origin = `http://127.0.0.1:${(server.httpServer!.address() as { port: number }).port}`;
  }, 60_000);
  afterAll(() => server?.close());

  it("answers for the API, runs middleware, and gives the browser a stand-in", async () => {
    expect(await (await fetch(`${origin}/api/me`, { headers: { cookie: "user=Ana" } })).json()).toEqual({ user: "Ana" });
    expect((await fetch(`${origin}/api/me`)).status).toBe(401);
    const added = await fetch(`${origin}/api/notes`, { method: "POST", body: '{"text":"x"}', headers: { "content-type": "application/json" } });
    expect(added.status).toBe(201);
    const page = await fetch(`${origin}/account`, { headers: { cookie: "user=Ana", accept: "text/html" } });
    expect(await page.text()).toContain("Account of Ana");
    expect((await fetch(`${origin}/account`, { headers: { accept: "text/html" }, redirect: "manual" })).status).toBe(302);
    const code = await (await fetch(`${origin}/src/server/session.ts`)).text();
    expect(code).toContain("only runs on the server");
    expect(code).not.toContain("password of the database");
  }, 30_000);
});
