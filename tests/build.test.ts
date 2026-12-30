// @vitest-environment node
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "vite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import composeTs from "../plugin/index.js";

let outDir: string;
const read = (file: string) => readFile(join(outDir, file), "utf8");
beforeAll(async () => {
  vi.stubEnv("NODE_ENV", "production"); // Vitest sets "test", which would build a dev bundle
  outDir = await mkdtemp(join(tmpdir(), "compose-typescript-"));
  await build({
    root: join(import.meta.dirname, "fixture"), configFile: false, base: "/repo/", logLevel: "error",
    plugins: [composeTs()], build: { outDir, emptyOutDir: true },
  });
}, 30_000);
afterAll(async () => {
  vi.unstubAllEnvs();
  await rm(outDir, { recursive: true, force: true });
});

describe("build output", () => {
  it("writes one HTML file per page and language, filled with data", async () => {
    expect(await read("index.html")).toMatch(/<html lang="id"[\s\S]*<h1[^>]*>Hello id 17<\/h1>/);
    expect(await read("en/index.html")).toMatch(/<html lang="en"[\s\S]*<h1[^>]*>Hello en 17<\/h1>/);
    expect(JSON.parse(await read("en/data.json"))).toEqual({ status: 200, data: { greeting: "Hello en 17" } });
    expect(await read("sitemap.xml")).toContain("<loc>https://fixture.test/repo/en/about</loc>");
  });

  it("links to the same feed in both languages and adds the base once", async () => {
    const rss = await read("rss.xml");
    expect(rss).toContain('<rss version="2.0"');
    expect(rss).toContain("<link>https://fixture.test/repo/</link>");
    expect(rss).toContain("<link>https://fixture.test/repo/en/about</link>");
    for (const path of ["index.html", "en/index.html"]) {
      expect(await read(path)).toContain('rel="alternate" type="application/rss+xml" title="Fixture" href="https://fixture.test/repo/rss.xml"');
    }
  });

  it("puts the base path in front of each robots.txt rule and the sitemap address", async () => {
    expect(await read("robots.txt")).toBe(
      "User-agent: *\nDisallow: /repo/drafts/\nDisallow: /repo/search\nSitemap: https://fixture.test/repo/sitemap.xml\n",
    );
  });

  it("puts the base path in front of links and files", async () => {
    const html = await read("en/index.html");
    expect(html).toContain('href="/repo/en/about"');
    expect(html).toContain('src="/repo/logo.svg"');
  });

  it("keeps load(), hot reload, and the developer panel out of the browser bundle", async () => {
    const files = await readdir(join(outDir, "assets"));
    const js = (await Promise.all(files.filter((f) => f.endsWith(".js")).map((f) => read(join("assets", f))))).join("");
    expect(js).toContain("Click");
    expect(js).not.toContain("server-only-token");
    expect(js).not.toContain("Feed item");
    expect(js).not.toMatch(/import\.meta\.hot|Hot reload|__compose-typescript|compose-typescript:stage/);
    expect(js).not.toMatch(/compose-typescript-(panel|button)|compose-typescript:panel|madeAt/);
    // What looks for findings, records, and watches timers. `sizeOf` is what a state list tells it.
    expect(js).not.toMatch(/sizeOf|compose-typescript recording|trackGroup|setInterval=|probably still in memory|without key\(\)|Nobody since the panel/);
    // An app that is no guest on another page does not have what makes one.
    expect(js).not.toMatch(/data-k-frame|adoptedStyleSheets/);
    // Counting, and the watches of the dev server for loops and waste.
    expect(js).not.toMatch(/\.(runs|skips)\b|Developer tools|again and again|for nothing/);
    // What the tab "Network" notes and pretends. dev-network-build.test.ts looks at a page with requests.
    expect(js).not.toMatch(/pretend|\[covered\]|probably not read/i);
  });
});
