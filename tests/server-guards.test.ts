// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildApp as createApp } from "../src/app/create-app.ts";
import { type ServerLoadContext } from "../src/framework.ts";
// @ts-expect-error part of the build output, without types
import { clientAddressOf } from "../plugin/server/node-http.mjs";
import { buildServer as createServer } from "../src/server/create-server.ts";
import { ScriptNonce, apiRoute, contentSecurityPolicy, createRateLimiter, rateLimit, type Middleware } from "../src/server/index.ts";
import { Text } from "../src/ui/index.ts";

const files = { template: '<!doctype html><html><head><script>own()</script><script nonce="x">a()</script></head><body><div id="app"></div><script type="module" src="/a.js"></script></body></html>', pages: {}, texts: {}, lazy: {} };
const seen: (string | null)[] = [];
const load = ({ clientAddress, get }: ServerLoadContext) => { seen.push(clientAddress); return { nonce: get(ScriptNonce), text: "<script>evil()</script><style id=\"compose-typescript-css\">" }; };
const Page = ({ data }: { data: { text: string } }) => Text(data.text);
const app = createApp({
  rendering: "server", pages: {
    "./pages/index.ts": { default: Page, load, meta: ({ data }: { data: { text: string } }) => ({ title: data.text, description: data.text, jsonLd: { name: data.text } }) },
    "./pages/slow.ts": { default: Page, load, streaming: true, Placeholder: () => Text("wait") },
  },
});
const serverWith = (...middleware: Middleware[]) => createServer({ middleware, api: { "./api/who.ts": { default: apiRoute({ get: ({ clientAddress }) => clientAddress, post: () => "sent" }) } } });
const ask = (server: ReturnType<typeof serverWith>, path: string, clientAddress: string | null = "1.2.3.4", init: RequestInit = {}) =>
  server.handle(app, new Request(`https://shop.test${path}`, init), files, vi.fn(), { clientAddress });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe("who is asking", () => {
  it("is known to load() and to routes", async () => {
    seen.length = 0;
    await ask(serverWith(), "/");
    await ask(serverWith(), "/", null);
    expect(seen).toEqual(["1.2.3.4", null]);
    expect(await (await ask(serverWith(), "/api/who")).json()).toBe("1.2.3.4");
  });

  it("is only taken from a header when a proxy is known to have written it", () => {
    const req = (forwarded?: string) => ({ headers: { "x-forwarded-for": forwarded }, socket: { remoteAddress: "10.0.0.1" } });
    expect(clientAddressOf(req("6.6.6.6"))).toBe("10.0.0.1");
    expect(clientAddressOf(req("6.6.6.6, 1.2.3.4"), 1)).toBe("1.2.3.4");
    expect(clientAddressOf(req("6.6.6.6, 1.2.3.4, 10.0.0.2"), 2)).toBe("1.2.3.4");
    expect(clientAddressOf(req(), 1)).toBe("10.0.0.1");
  });
});

describe("createRateLimiter()", () => {
  it("counts every visitor on their own, and begins anew after a while", () => {
    vi.useFakeTimers();
    const limiter = createRateLimiter({ max: 2, perSeconds: 60 });
    expect([limiter.take("a"), limiter.take("a"), limiter.take("b")]).toEqual([0, 0, 0]);
    vi.advanceTimersByTime(15_000);
    expect([limiter.take("a"), limiter.take("b")]).toEqual([45, 0]);
    vi.advanceTimersByTime(45_000);
    expect(limiter.take("a")).toBe(0);
  });

  it("knows the addresses of one visitor", () => {
    const isSame = (a: string, b: string) => { const limiter = createRateLimiter({ max: 1, perSeconds: 60 }); limiter.take(a); return limiter.take(b) > 0; };
    expect([["1.2.3.4", "::ffff:1.2.3.4"], ["2001:db8:1:2::1", "2001:0db8:1:2:ffff::9"], ["fe80::1%en0", "fe80::2"]].map(([a, b]) => isSame(a, b))).toEqual([true, true, true]);
    expect([["1.2.3.4", "1.2.3.5"], ["2001:db8:1:2::1", "2001:db8:1:3::1"], ["user:1", "user:2"]].map(([a, b]) => isSame(a, b))).toEqual([false, false, false]);
  });

  it("limits nobody when the host does not say who asks, and complains once", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const limiter = createRateLimiter({ max: 1, perSeconds: 60 });
    expect([limiter.take(null), limiter.take(null), limiter.take(null)]).toEqual([0, 0, 0]);
    expect(warn).toHaveBeenCalledOnce();
  });

  it("does not fill the memory", () => {
    const limiter = createRateLimiter({ max: 1, perSeconds: 60 });
    limiter.take("first");
    for (let i = 0; i < 50_000; i++) limiter.take(`n${i}`);
    expect([limiter.take("n49999") > 0, limiter.take("first")]).toEqual([true, 0]);
  });
});

it("rateLimit() answers with 429, in the way that was asked for", async () => {
  const server = serverWith(rateLimit({ max: 1, perSeconds: 60, methods: ["POST"] }));
  const post = { method: "POST" };
  expect((await ask(server, "/api/who", "a", post)).status).toBe(200);
  const refused = await ask(server, "/api/who", "a", post);
  expect([refused.status, refused.headers.get("retry-after"), await refused.json()]).toEqual([429, "60", { error: "Too many requests" }]);
  expect((await ask(server, "/", "a", post)).headers.get("content-type")).toContain("text/plain");
  expect((await ask(server, "/api/who", "a")).status).toBe(200);
  expect((await ask(server, "/api/who", "b", post)).status).toBe(200);
});

describe("contentSecurityPolicy()", () => {
  const policyOf = (answer: Response) => Object.fromEntries((answer.headers.get("content-security-policy") ?? "").split("; ").map((part) => [part.split(" ")[0], part.split(" ").slice(1)]));
  const served = async (path: string, ...more: Parameters<typeof contentSecurityPolicy>) => {
    vi.stubEnv("DEV", false);
    try {
      const answer = await ask(serverWith(contentSecurityPolicy(...more)), path);
      return { answer, html: await answer.text() };
    } finally { vi.unstubAllEnvs(); }
  };

  it.each(["/", "/slow"])("gives a number to what the framework wrote on %s, and to nothing that came from data", async (path) => {
    const { answer, html } = await served(path);
    const number = /'nonce-([^']+)'/.exec(answer.headers.get("content-security-policy")!)![1];
    const tags = html.match(/<(script|style)\b[^>]*>/g)!.filter((tag) => !/type="application/.test(tag));
    expect(tags.length).toBeGreaterThan(4);
    expect(tags.filter((tag) => !tag.includes(`nonce="${number}"`))).toEqual(['<script nonce="x">']);
    expect(html).not.toContain("<script>evil()");
    expect(html).not.toMatch(/nonce="[^"]+">evil/);
  });

  it("has another number every time, and load() knows it", async () => {
    const [a, b] = [await served("/"), await served("/")];
    expect(a.answer.headers.get("content-security-policy")).not.toBe(b.answer.headers.get("content-security-policy"));
    expect(a.html).toContain(`"nonce":"${/'nonce-([^']+)'/.exec(a.answer.headers.get("content-security-policy")!)![1]}"`);
  });

  it("takes other sources, and keeps the number", async () => {
    const policy = policyOf((await served("/", { "script-src": ["'self'", "https://maps.test"], "connect-src": ["https://api.test"] })).answer);
    expect([policy["script-src"].slice(0, 2), policy["script-src"].length, policy["connect-src"], policy["object-src"]]).toEqual([["'self'", "https://maps.test"], 3, ["https://api.test"], ["'none'"]]);
  });

  it("is not on what is no page", async () => {
    expect((await served("/data.json")).answer.headers.get("content-security-policy")).toBeNull();
    expect((await served("/api/who")).answer.headers.get("content-security-policy")).toBeNull();
  });
});
