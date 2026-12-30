// @vitest-environment node
import { describe, expect, it } from "vitest";
import { buildApp as createApp } from "../src/app/create-app.ts";
import { type AppOptions } from "../src/framework.ts";

describe("a sitemap that is made when somebody asks", () => {
  const files = { template: '<html><head></head><body><div id="app"></div></body></html>', pages: {}, texts: {}, lazy: {}, exported: ["/about", "/en/about"] };
  const make = (more: AppOptions["pages"] = {}) => createApp({
    site: { name: "Shop", url: "https://shop.test" }, i18n: { locales: ["id", "en"] }, pages: {
      "./pages/about.ts": { default: () => {} },
      "./pages/thanks.ts": { default: () => {}, rendering: "server", sitemap: false },
      "./pages/orders.ts": { default: () => {}, rendering: "server" },
      "./pages/products/[slug].ts": {
        default: () => {}, rendering: "server", sitemap: async ({ locale }: { locale: string }) => [{ params: { slug: `rain & ${locale}` }, lastModified: "2026-12-28" }],
      },
      ...more,
    },
  });
  const ask = (app: ReturnType<typeof make>) => app.handle(new Request("https://shop.test/sitemap.xml"), files);

  it("has exported pages, pages per request, and what a page lists", async () => {
    const app = make();
    const answer = await ask(app);
    const found = [...(await answer.text()).matchAll(/<loc>https:\/\/shop\.test([^<]*)<\/loc>(?:<lastmod>([^<]*))?/g)].map(([, url, day]) => [url, day]);
    expect(answer.headers.get("content-type")).toContain("application/xml");
    expect(found).toEqual([["/about", undefined], ["/en/about", undefined], ["/orders", undefined], ["/en/orders", undefined], ["/products/rain%20%26%20id", "2026-12-28"], ["/en/products/rain%20%26%20en", "2026-12-28"]]);
    await app.listRoutes();
    expect(Object.keys(app.siteFiles(files.exported))).toEqual(["robots.txt"]);
  });

  it("names only listed addresses as alternates", async () => {
    const entries = (await (await ask(make())).text()).split("<url>");
    const linksOf = (path: string) => entries.find((e) => e.includes(`<loc>https://shop.test${path}</loc>`))!.match(/hreflang="[a-z]+"/g);
    expect(linksOf("/about")).toEqual(['hreflang="id"', 'hreflang="en"']);
    // The slug of the other language is a different one, so there is no such page.
    expect(linksOf("/products/rain%20%26%20id")).toBeNull();
  });

  it("is a file when no page needs it to be made", async () => {
    const app = make({ "./pages/products/[slug].ts": { default: () => {}, rendering: "server" } });
    await app.listRoutes();
    const sitemap = app.siteFiles(files.exported)["sitemap.xml"];
    expect([sitemap.includes("/orders"), sitemap.includes("/thanks")]).toEqual([true, false]);
    expect((await ask(app)).status).toBe(404);
  });
});

describe("robots.txt", () => {
  const robots = (disallow?: readonly string[]) => createApp({
    pages: {}, site: { name: "Shop", url: "https://shop.test", robots: disallow && { disallow } },
  }).siteFiles([])["robots.txt"];

  it("keeps the default file when no paths are excluded", () => {
    expect(robots()).toBe("User-agent: *\nAllow: /\nSitemap: https://shop.test/sitemap.xml\n");
    expect(robots([])).toBe(robots());
  });

  it("can disallow the whole site without an Allow for the same path", () => {
    expect(robots(["/"])).toBe("User-agent: *\nDisallow: /\nSitemap: https://shop.test/sitemap.xml\n");
  });

  it.each(["drafts", "/drafts\n/archive", "/drafts#note"])("reports an invalid path %j", (path) => {
    expect(() => robots([path])).toThrow(/site.robots.disallow/);
  });
});
