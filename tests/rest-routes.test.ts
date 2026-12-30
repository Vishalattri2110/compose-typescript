// @vitest-environment node
import { resolve, sep } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { buildApp as createApp } from "../src/app/create-app.ts";
import { type AppOptions } from "../src/framework.ts";
import { patternSource } from "../src/app/template.ts";
import { buildRoutes, fillPattern, matchRoute } from "../src/router/routes.ts";
import { covers, mayCover } from "../src/server/addresses.ts";
import { buildServer as createServer } from "../src/server/create-server.ts";
import { apiRoute, middleware } from "../src/server/index.ts";
import { Text } from "../src/ui/index.ts";

const i18n = { locales: ["en", "id"] };
const page = { default: () => {} };
const routesOf = (...files: string[]) => buildRoutes(Object.fromEntries(files.map((file) => [`./pages/${file}.ts`, page])));
const at = (routes: ReturnType<typeof routesOf>, url: string) => {
  const { route, params, locale, status } = matchRoute(routes, url, i18n);
  return status === 404 ? 404 : [route!.pattern, params, locale];
};
const docs = routesOf("docs/[...slug]", "docs/index", "docs/[one]", "docs/about", "docs/[one]/edit", "docs/api/[...name]", "404");

describe("a page for the rest of an address", () => {
  it("gets every part, decoded, with slashes between them", () => {
    const routes = routesOf("docs/[...slug]");
    expect(at(routes, "/docs/a")).toEqual(["/docs/[...slug]", { slug: "a" }, "en"]);
    expect(at(routes, "/id/docs/a/b%20c/%C3%A9/")).toEqual(["/docs/[...slug]", { slug: "a/b c/é" }, "id"]);
    expect(at(routes, "/docs/a/index.html")).toEqual(["/docs/[...slug]", { slug: "a" }, "en"]);
  });

  it("does not answer for the folder itself", () => {
    expect([at(routesOf("docs/[...slug]"), "/docs"), at(routesOf("docs/[...slug]"), "/docs/"), at(routesOf("[...all]"), "/")]).toEqual([404, 404, 404]);
    expect(at(docs, "/docs")).toEqual(["/docs", {}, "en"]);
  });

  it("comes after fixed names and names for one part", () => {
    const patternAt = (url: string) => at(docs, url)[0 as never];
    expect(["/docs/about", "/docs/x", "/docs/x/edit", "/docs/x/y", "/docs/api/a/b", "/docs/api", "/docs/about/more"].map(patternAt))
      .toEqual(["/docs/about", "/docs/[one]", "/docs/[one]/edit", "/docs/[...slug]", "/docs/api/[...name]", "/docs/[one]", "/docs/[...slug]"]);
  });

  it("never stands in for the page about missing pages", () => {
    const routes = routesOf("[...all]", "404");
    expect([at(routes, "/404"), at(routes, "/id/404"), at(routes, "/404/x")]).toEqual([404, 404, ["/[...all]", { all: "404/x" }, "en"]]);
  });

  it("is the end of a route", () => {
    expect(() => routesOf("[...path]/edit")).toThrow("./pages/[...path]/edit.ts: a name such as [...rest] takes everything up to the end of the address");
    expect(() => routesOf("docs/[[...slug]]")).toThrow("add an index.ts next to [...rest].ts");
    expect(at(routesOf("docs/[...slug]/index"), "/docs/a/b")).toEqual(["/docs/[...slug]", { slug: "a/b" }, "en"]);
  });
});

describe("what an address cannot bring in", () => {
  const routes = routesOf("[...path]");
  /** What gets through, as an app would use it for a file. */
  const fileOf = (address: string) => {
    const found = matchRoute(routes, address, i18n);
    return found.status === 404 ? null : resolve("/srv/files", found.params.path);
  };

  it("slashes that hide in a part, parts that lead up, and broken encodings are no page", () => {
    for (const address of ["/a%2Fb", "/a%2fb", "/a/..%2F..%2Fetc", "/%2Fetc/passwd", "/a%5Cb", "/..%5C..%5Cb", "/a/%2E%2E/b", "/a/../b", "/./a", "/%2e", "/a%00.txt", "/a/%", "/a/%E0%A4%A"]) {
      expect(at(routes, address), address).toBe(404);
    }
  });

  it("several slashes in a row count as one, so no part is empty", () => {
    expect(["//a//b///c//", "/a//b/c"].map((address) => at(routes, address))).toEqual(Array(2).fill(["/[...path]", { path: "a/b/c" }, "en"]));
  });

  it("what looks like the encoding of something else stays text", () => {
    expect(at(routes, "/%252e%252e%252fa")).toEqual(["/[...path]", { path: "%2e%2e%2fa" }, "en"]);
    expect(at(routes, "/.../..a/.env")).toEqual(["/[...path]", { path: ".../..a/.env" }, "en"]);
  });

  it("stays in the folder, however the pieces are put together", () => {
    const pieces = ["..", ".", "%2e", "%2E%2e", "%2f", "%5c", "/", "//", "a", "%00", "%252e", "\\", "%", "etc"];
    let some = 0;
    for (const a of pieces) for (const b of pieces) for (const c of pieces) for (const d of pieces) {
      const file = fileOf(`/${a}${b}${c}${d}`);
      if (file === null) continue;
      some++;
      if (!file.startsWith(`/srv/files${sep}`)) expect.fail(`/${a}${b}${c}${d} leads to ${file}`);
    }
    expect(some).toBeGreaterThan(1000);
  });

  it("a very long address takes no longer than its length", () => {
    const from = performance.now();
    const deep = "/a".repeat(200_000);
    expect(matchRoute(routes, deep, i18n).params.path).toHaveLength(399_999);
    const source = new RegExp(patternSource(routesOf("docs/[...slug]")[0], i18n));
    expect([source.test(`/docs${deep}`), source.test(`/docs${"/".repeat(200_000)}`), source.test(`/docs${deep}//`)]).toEqual([true, false, false]);
    expect(performance.now() - from).toBeLessThan(2000);
  });
});

describe("the address of a page for the rest", () => {
  const [route] = routesOf("docs/[...slug]");

  it("is the one that leads back to it", () => {
    for (const slug of ["a", "a/b", "a b/c?d#e", "50%/é", "a:b/@c", ".../x"]) expect(at([route], fillPattern(route, { slug }))).toEqual(["/docs/[...slug]", { slug }, "en"]);
    expect(fillPattern(route, { slug: "a b/c?d" })).toBe("/docs/a%20b/c%3Fd");
  });

  it("is refused for a value that would lead elsewhere", () => {
    for (const slug of ["", "/a", "a/", "a//b", "..", "a/../b", "a\\b", "a/data.json", "index.html", undefined, ["a", "b"]]) {
      expect(() => fillPattern(route, { slug } as never), String(slug)).toThrow("./pages/docs/[...slug].ts: slug cannot be");
    }
  });
});

it("the regular expression for hosts and the service worker takes the same addresses", () => {
  const source = new RegExp(patternSource(routesOf("docs/[...slug]")[0], i18n));
  expect(["/docs/a", "/docs/a/b/", "/id/docs/a/b", "/docs/a//b", "/docs", "/docs/", "/docsa/b", "/x/docs/a"].map((path) => source.test(path))).toEqual([true, true, true, true, false, false, false, false]);
});

describe("the sitemap", () => {
  const files = { template: '<html><head></head><body><div id="app"></div></body></html>', pages: {}, texts: {}, lazy: {} };
  const make = (pages: AppOptions["pages"]) => createApp({ site: { name: "Docs", url: "https://docs.test" }, i18n, pages });

  it("has exported addresses once, with their other languages", async () => {
    const app = make({
      "./pages/docs/about.ts": page,
      "./pages/docs/[...slug].ts": { ...page, staticPaths: ({ locale }: { locale: string }) => [{ slug: "about" }, { slug: "a/b" }, ...(locale === "id" ? [{ slug: "c/d" }] : [])] },
    });
    const { urls } = await app.listPages();
    expect(urls).toEqual(["/docs/about", "/id/docs/about", "/docs/a/b", "/id/docs/a/b", "/id/docs/c/d"]);
    const entries = app.siteFiles(urls)["sitemap.xml"].split("<url>");
    const linksOf = (path: string) => [...entries.find((e) => e.includes(`<loc>https://docs.test${path}</loc>`))!.matchAll(/href="https:\/\/docs\.test([^"]+)"/g)].map(([, href]) => href);
    expect(linksOf("/docs/a/b")).toEqual(["/docs/a/b", "/id/docs/a/b"]);
    expect(linksOf("/id/docs/c/d")).toEqual([]);
  });

  it("asks a page per request for its addresses", async () => {
    const app = make({ "./pages/docs/[...slug].ts": { ...page, rendering: "server", sitemap: () => [{ params: { slug: "a/b c" }, lastModified: "2026-12-30" }] } });
    const text = await (await app.handle(new Request("https://docs.test/sitemap.xml"), files)).text();
    expect(text).toContain("<loc>https://docs.test/id/docs/a/b%20c</loc><lastmod>2026-12-30</lastmod>");
    expect(text).toContain('hreflang="en" href="https://docs.test/docs/a/b%20c"');
  });
});

describe("middleware and routes of src/api", () => {
  const files = { template: '<html><head></head><body><div id="app"></div></body></html>', pages: {}, texts: {}, lazy: {} };
  const seen = vi.fn();
  const Page = ({ params }: { params: { slug: string } }) => Text(`slug ${params.slug}`);
  const app = createApp({ rendering: "server", i18n, pages: { "./pages/docs/[...slug].ts": { default: Page, load: ({ params }: { params: { slug: string } }) => void seen(params.slug) } } });
  const api = {
    "./api/files/[...path].ts": { default: apiRoute({ get: ({ params }) => { seen(params.path); return params; } }) },
    "./api/files/[id].ts": { default: apiRoute({ get: ({ params }) => params }) }, "./api/files/latest.ts": { default: apiRoute({ get: () => "latest" }) },
  };
  const guard = middleware({ on: ["/docs/secret/**", "/api/files/secret/**"] }, () => new Response("No", { status: 403 }));
  const ask = (path: string, routes: object = api) => createServer({ api: { ...routes }, middleware: [guard] }).handle(app, new Request(`https://docs.test${path}`), files);

  it("a route gets the rest too, in the same order", async () => {
    const answers = await Promise.all(["/api/files/a/b%20c", "/api/files/a", "/api/files/latest", "/api/files", "/api/files/a%2Fb/c", "/api/files/a/%2e%2e%2fb"].map(async (path) => {
      const answer = await ask(path);
      return [answer.status, await answer.json()];
    }));
    expect(answers).toEqual([[200, { path: "a/b c" }], [200, { id: "a" }], [200, "latest"], ...Array(3).fill([404, { error: "Not found" }])]);
  });

  it("no way to write an address gets around middleware for a part of it", async () => {
    seen.mockClear();
    const onlyRest = { "./api/files/[...path].ts": api["./api/files/[...path].ts"] };
    const [secrets, joints, ends] = [["secret", "%73ecret", "s%65cret", "./secret", "x/../secret", "%2e/secret"], ["/", "//", "%2F", "%2f", "%5C", "\\", "/./", "/%2e%2e/secret/"], ["a", "a/b", "a%2Fb", "", "data.json"]];
    for (const start of ["/docs", "/id/docs", "//docs", "/docs/", "/api/files", "/api//files"]) for (const secret of secrets) for (const joint of joints) for (const end of ends) {
      const path = `${start}/${secret}${joint}${end}`;
      const answer = await ask(path, onlyRest);
      expect([308, 403, 404], path).toContain(answer.status);
    }
    expect(seen).not.toHaveBeenCalled();
    expect((await ask("/docs/open/a")).status).toBe(200);
    expect(seen).toHaveBeenCalledWith("open/a");
  });

  it("a pattern may cover pages of a route for the rest", () => {
    expect(["/docs/**", "/docs/a/**", "/docs/a/b", "/docs/*", "/**", "/*/a/b/**"].map((pattern) => mayCover(pattern, "/docs/[...slug]"))).toEqual(Array(6).fill(true));
    expect(["/docs", "/shop/a/**", "/shop"].map((pattern) => mayCover(pattern, "/docs/[...slug]"))).toEqual([false, false, false]);
    expect(covers("/docs/a/**", "/docs/a/b/c")).toBe(true);
  });

  it("the build finds out about a page of the browser that middleware cannot protect", async () => {
    const open = createApp({ i18n, pages: { "./pages/docs/[...slug].ts": { ...page, rendering: "browser" } } });
    await expect(createServer({ middleware: [guard] }).check(open)).rejects.toThrow('Middleware is on "/docs/secret/**", which includes /docs/[...slug]. That page is made in the browser');
  });
});

describe("a slash that hides in a part", () => {
  const app = createApp({ rendering: "server", pages: { "./pages/files/[id].ts": { default: () => {} , load: ({ params }: { params: Record<string, string> }) => params } } });
  const files = { template: '<html><head></head><body><div id="app"></div></body></html>', pages: {}, texts: {}, lazy: {} };
  const status = async (path: string) => (await app.handle(new Request(`https://shop.test${path}`), files)).status;

  it("is no part of [one] either, or middleware on a folder would not see it", async () => {
    expect(await status("/files/a%20b")).toBe(200);
    expect(await status("/files/caf%C3%A9.txt")).toBe(200);
    for (const path of ["/files/secret%2Fa", "/files/secret%2fa", "/files/secret%5Ca", "/files/a%00"]) expect(await status(path), path).toBe(404);
  });
});
