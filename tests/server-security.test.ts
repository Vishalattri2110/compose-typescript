// @vitest-environment node
import { EventEmitter } from "node:events";
import type { IncomingMessage } from "node:http";
import { afterEach, describe, expect, it, vi } from "vitest";
// @ts-expect-error plain JS module
import { sendResponse, toRequest } from "../plugin/server/node-http.mjs";
import { buildApp as createApp } from "../src/app/create-app.ts";
import { Element, Embed, Link, LocalRouter, Modifier, formAction, redirect, renderToString } from "../src/framework.ts";
import { buildServer as createServer } from "../src/server/create-server.ts";
import { isSingleValue } from "../src/style/css-value.ts";
import { Text } from "../src/ui/index.ts";

afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("the address of a request", () => {
  const addressOf = (url: string, { host = "site.test", origin }: { host?: string; origin?: string } = {}) =>
    toRequest({ url, method: "GET", headers: { host } } as unknown as IncomingMessage, { origin }).request.url;

  it("belongs to this site, whatever the first line of the request says", () => {
    expect(addressOf("/a?b=c")).toBe("http://site.test/a?b=c");
    for (const url of ["//evil.test/a?b=c", "http://evil.test/a?b=c", "/\\evil.test/a?b=c", "https://user@evil.test:99/a?b=c"]) {
      expect(new URL(addressOf(url, { origin: "https://shop.test" })).origin, url).toBe("https://shop.test");
      expect(new URL(addressOf(url)).origin, url).toBe("http://site.test");
    }
    expect(addressOf("http://evil.test/a?b=c", { origin: "https://shop.test" })).toBe("https://shop.test/a?b=c");
    expect(addressOf("*")).toBe("http://site.test/");
  });
});

it("work for a visitor who has left ends, whichever way the runtime tells", async () => {
  for (const tell of [(res: any) => res.emit("close"), (res: any) => res.req.emit("aborted")]) {
    const [abort, cancel] = [vi.fn<() => void>(), vi.fn<() => void>()];
    const res = Object.assign(new EventEmitter(), { req: new EventEmitter(), setHeader: () => {}, write: () => false, end: () => {}, writableFinished: false });
    const sending = sendResponse(new Response(new ReadableStream({ start: (c) => c.enqueue(new Uint8Array(10)), cancel })), res, abort);
    await new Promise((done) => setTimeout(done, 5));
    tell(res);
    await sending;
    expect([abort.mock.calls.length, cancel.mock.calls.length]).toEqual([1, 1]);
  }
});

describe("addresses inside the site", () => {
  it("redirect() refuses what only looks like a path", () => {
    for (const href of ["//evil.test", "/\\evil.test", "/\t/evil.test", "/\n/evil.test", "/\r\\evil.test", "https:/\t/evil.test", "javascript:alert(1)", "\u0001javascript:alert(1)"]) {
      expect(() => redirect(href), JSON.stringify(href)).toThrow("redirect() needs");
    }
    for (const href of ["/", "/sign-in?next=/a b", "https://other.test/x"]) expect(() => redirect(href)).toThrow(`Redirect to ${href}`);
  });

  it("the path of a page never starts with two slashes, so a link to it stays here", async () => {
    const Page = () => Element("nav", {}, () => Link({ href: LocalRouter.current.match.path, locale: "id" }, () => Text("Bahasa Indonesia")));
    const app = createApp({ pages: { "./pages/[name].ts": { default: Page } }, i18n: { locales: ["id", "en"] } });
    for (const url of ["//evil.test", "/en//evil.test", "/en///evil.test/"]) {
      expect((await app.renderPage(url, { status: 200 })).html, url).toContain('href="/evil.test"');
    }
  });
});

describe("an address that begins with several slashes", () => {
  const files = { template: '<html><head></head><body><div id="app"></div></body></html>', pages: {}, texts: {}, lazy: {} };
  const load = vi.fn<(context: { request: Request }) => string>(() => "x");
  const save = vi.fn<() => void>();
  const app = createApp({
    rendering: "server",
    pages: { "./pages/[shop]/sign-in.ts": { default: () => Text("Sign in"), load, actions: { save: formAction({ initial: { name: "" } }, async () => save()) } } },
  });
  const ask = (path: string, init?: RequestInit) => new Request(`https://shop.test${path}`, init);

  it("leads to the one with a single slash, before a page, a form, or load() sees it", async () => {
    const form = { method: "POST", body: new URLSearchParams({ $action: "save", name: "x" }), headers: { "sec-fetch-site": "same-origin" } };
    for (const [path, init] of [["//evil.test/sign-in"], ["///evil.test/sign-in?a=1"], ["/\\evil.test/sign-in"], ["//evil.test/sign-in/data.json"], ["//evil.test/sign-in", form]] as [string, RequestInit?][]) {
      for (const answer of [await app.handle(ask(path, init), files), await createServer({}).handle(app, ask(path, init), files)]) {
        expect(answer.status, path).toBe(308);
        expect(new URL(answer.headers.get("location")!, "https://shop.test").origin, path).toBe("https://shop.test");
      }
    }
    expect([load, save].map((one) => one.mock.calls.length)).toEqual([0, 0]);
    expect((await app.handle(ask("/evil.test/sign-in"), files)).status).toBe(200);
  });
});

describe("style values", () => {
  const css = (color: string) => renderToString(() => Element("div", { modifier: Modifier.css({ color }) }));
  const inline = (color: string) => renderToString(() => Element("div", { modifier: Modifier.style({ color }) })).html;

  it("hold one declaration, also when they come from somebody else", () => {
    const more = "position:fixed;x:";
    for (const value of [
      "red;position:fixed", "red;background:url(https://evil.test/x)", "red/*", 'red"', "url(a", "red;", "red'", '"a""', "red\\", "a)", "(a]", "f(a]b)",
      // What browsers read in another way than it looks.
      `red \\(;${more}\\)`, `red "\f;${more}"`, `red "\r;${more}"`, `red "\n;${more}"`, `url(x");${more}("w)`, "url(a b)", "curl(/*)", "\u00e9url(/*)", `u\\72l(x");${more}("w)`, "red \\\n;a:b",
    ]) {
      expect(() => css(value), value).toThrow(/Invalid CSS value/);
      expect(inline(value), value).toBe("<div></div>");
    }
    for (const value of ["red", "var(--a, rgb(1 2 3))", 'url("data:image/png;base64,AA==")', "url(data:image/png;base64,AA==)", "'a;b'", '"\\201C" "\\201D"', '"Inter","Inter fallback",sans-serif', 'url("a\\"b") 0 0', "calc(1px + (2px * 3))", "url( 'a;b' )", '"/*"', "[full] 1fr"]) {
      expect(css(value).css, value).toContain(`color:${value}`);
      expect(inline(value), value).toContain("style=");
    }
  });

  it("are read once, however long they are", () => {
    const start = performance.now();
    for (const value of ['\\"', "(", "url(", '"a"', "\\"]) isSingleValue(value.repeat(100_000));
    expect(performance.now() - start).toBeLessThan(1000);
  });
});

describe("what one of many people has entered", () => {
  const Page = (address: string, color: string) => () => Element("div", {}, () => {
    Link({ href: address }, () => Text("Website"));
    Embed({ src: address, title: "Video" });
    Text("Name", { modifier: Modifier.color(color) });
  });

  it("is left out in production, and does not take the page from everybody else", () => {
    vi.stubEnv("DEV", false);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const page = createApp({ pages: { "./pages/index.ts": { default: Page("java\tscript:alert(1)", "red;position:fixed") } } });
    return page.renderPage("/", { status: 200 }).then(({ html, head }) => {
      expect(html).toMatch(/<a[^>]*>.*Website/);
      expect(html).not.toMatch(/href=|src=|alert/);
      expect(html + head).not.toContain("position:fixed");
      expect(log.mock.calls.flat().join("\n")).toMatch(/Link does not accept[^]*Embed does not accept[^]*Invalid CSS value for color/);
    });
  });

  it("is an error while developing", () => {
    expect(() => renderToString(() => Embed({ src: " JavaScript:alert(1)", title: "x" }))).toThrow("Embed does not accept a javascript: address");
  });

  it("cannot be the name of an attribute or a property", () => {
    const Tag = (attrs: Record<string, string>, style = {}) => renderToString(() => Element("p", { attrs, modifier: Modifier.style(style) })).html;
    expect(Tag({ "data-a:b.c@d": "1" })).toContain('data-a:b.c@d="1"');
    for (const name of ["data-x onclick=alert(1) y", "x>", "a/b", 'a"', "a=b", ""]) expect(() => Tag({ [name]: "1" }), name).toThrow("Invalid name in HTML");
    expect(() => Tag({}, { "a:b;color": "red" })).toThrow("Invalid name");
    expect(() => renderToString(() => Element("p", { modifier: Modifier.css({ "x}</style><script>": "1" } as never) }))).toThrow("Invalid name of a CSS property");
  });
});
