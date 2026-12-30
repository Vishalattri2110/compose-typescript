// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildApp as createApp } from "../src/app/create-app.ts";
import { notFound, redirect, type ServerLoadContext } from "../src/framework.ts";
import { buildServer as createServer } from "../src/server/create-server.ts";
import { apiRoute, middleware, requestValueOf, type ApiMethods, type ApiOptions, type Middleware, type MiddlewareHandler } from "../src/server/index.ts";
import { covers, mayCover } from "../src/server/addresses.ts";
import { Text } from "../src/ui/index.ts";

const SITE = "https://shop.test";
const files = { template: '<html><head></head><body><div id="app"></div></body></html>', pages: {}, texts: {}, lazy: {} };
const User = requestValueOf<string | null>(() => null);
const load = ({ get }: ServerLoadContext) => ({ user: get(User) });
const Page = ({ data }: { data: { user: string | null } }) => Text(`user ${data.user}`);
const app = createApp({
  rendering: "server", i18n: { locales: ["en", "id"] }, error: () => Text("Our error screen"),
  pages: { "./pages/index.ts": { default: Page, load }, "./pages/account/index.ts": { default: Page, load }, "./pages/account/[tab].ts": { default: Page, load }, "./pages/404.ts": { default: () => Text("Nothing here") } },
});
const serverWith = (methods: ApiMethods = {}, options: ApiOptions = {}, list: Middleware[] = []) =>
  createServer({ middleware: list, api: { "./api/notes/index.ts": { default: apiRoute(methods, options) }, "./api/notes/[id].ts": async () => ({ default: apiRoute(methods, options) }), "./api/notes/latest.ts": { default: apiRoute({ get: () => "latest" }) } } });
type Init = Omit<RequestInit, "headers"> & { headers?: Record<string, string> };
const ask = (server: ReturnType<typeof serverWith>, path: string, init: Init = {}, onError = vi.fn()) => server.handle(app, new Request(SITE + path, init), files, onError);
const json = (value: unknown, headers: Record<string, string> = {}): Init => ({ method: "POST", body: JSON.stringify(value), headers: { "content-type": "application/json", ...headers } });
const FOREIGN = { "sec-fetch-site": "cross-site" };
afterEach(() => { vi.restoreAllMocks(); });

describe("an API route", () => {
  it("is found by its file, with fixed names first", async () => {
    const server = serverWith({ get: ({ params }) => params });
    const answers = await Promise.all(["/api/notes", "/api/notes/", "/api/notes/a%20b", "/api/notes/latest", "/api/notes/a/b", "/api", "/id/api/notes"].map(async (path) => {
      const answer = await ask(server, path);
      return answer.headers.get("content-type")!.includes("json") ? [answer.status, await answer.json()] : [answer.status, "a page"];
    }));
    expect(answers).toEqual([[200, {}], [200, {}], [200, { id: "a b" }], [200, "latest"], [404, { error: "Not found" }], [404, { error: "Not found" }], [404, "a page"]]);
  });

  it("makes an answer out of what it gives back", async () => {
    const answers: [unknown, number, string][] = [[{ a: 1 }, 200, '{"a":1}'], [null, 200, "null"], [[], 200, "[]"], [undefined, 204, ""], [new Response("own", { status: 202 }), 202, "own"]];
    for (const [value, status, text] of answers) {
      const answer = await ask(serverWith({ get: () => value }), "/api/notes");
      expect([answer.status, await answer.text()]).toEqual([status, text]);
      // It may be about the person who asked.
      expect(answer.headers.get("cache-control")).toBe("private, no-cache");
    }
    const chosen = await ask(serverWith({ get: ({ response, cookies }) => { response.status = 201; response.headers.set("Cache-Control", "public, max-age=60"); response.headers.set("X-A", "1"); cookies.set("seen", "1"); return 1; } }), "/api/notes");
    expect([chosen.status, chosen.headers.get("x-a"), chosen.headers.getSetCookie().length, chosen.headers.get("cache-control")]).toEqual([201, "1", 1, "private, no-cache"]);
  });

  it("knows its methods", async () => {
    const server = serverWith({ get: () => "text", delete: () => undefined });
    const head = await ask(server, "/api/notes", { method: "HEAD" });
    expect([head.status, await head.text()]).toEqual([200, ""]);
    const wrong = await ask(server, "/api/notes", json({}));
    expect([wrong.status, wrong.headers.get("allow")]).toEqual([405, "GET, HEAD, DELETE"]);
    expect((await ask(server, "/api/notes", { method: "OPTIONS" })).status).toBe(405);
  });

  it("can say that something is not there or elsewhere, and tells nobody why it failed", async () => {
    expect((await ask(serverWith({ get: () => notFound() }), "/api/notes")).status).toBe(404);
    const moved = await ask(serverWith({ post: () => redirect("/thanks") }), "/api/notes", json({}));
    expect([moved.status, moved.headers.get("location")]).toEqual([303, "/thanks"]);
    const heard = vi.fn();
    const failed = await ask(serverWith({ get: () => { throw new Error("the password of the database"); } }), "/api/notes", {}, heard);
    expect([failed.status, await failed.json()]).toEqual([500, { error: "Internal server error" }]);
    expect(heard).toHaveBeenCalledWith(expect.objectContaining({ message: "the password of the database" }), expect.objectContaining({ during: "request" }));
  });

  it("reads JSON, and only as much of it as it may", async () => {
    const name = (sent: unknown) => (typeof (sent as { name?: unknown })?.name === "string" ? (sent as { name: string }).name : undefined);
    const server = serverWith({ post: ({ readBody }) => readBody(name) }, { maxBytes: 100 });
    const statusOf = async (init: Init) => (await ask(server, "/api/notes", init)).status;
    expect(await (await ask(server, "/api/notes", json({ name: "Ana" }))).json()).toBe("Ana");
    expect(await statusOf(json({ name: 1 }))).toBe(422);
    expect(await statusOf({ ...json({}), body: "{" })).toBe(400);
    expect(await statusOf({ ...json({ name: "Ana" }), headers: { "content-type": "text/plain" } })).toBe(415);
    expect(await statusOf(json({ name: "x".repeat(200) }))).toBe(413);
  });

  it("says where a schema found something", async () => {
    const schema = { "~standard": { version: 1 as const, vendor: "test", validate: async () => ({ issues: [{ message: "Too short", path: ["name", 0] }] }) } };
    const answer = await ask(serverWith({ post: ({ readBody }) => readBody(schema) }), "/api/notes", json({}));
    expect([answer.status, await answer.json()]).toEqual([422, { errors: { "name.0": "Too short" } }]);
  });
});

describe("requests from other websites", () => {
  it("cannot change anything", async () => {
    const run = vi.fn();
    const server = serverWith({ get: () => 1, post: run, put: run, patch: run, delete: run });
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) expect((await ask(server, "/api/notes", { method, headers: FOREIGN })).status, method).toBe(403);
    expect((await ask(server, "/api/notes", { method: "DELETE", headers: { origin: "https://evil.test" } })).status).toBe(403);
    expect(run).not.toHaveBeenCalled();
    // A program, such as the one behind a webhook.
    expect((await ask(server, "/api/notes", json({}))).status).toBe(204);
  });

  it("use a route that is open for them, but without the cookies of the visitor", async () => {
    const seen = vi.fn();
    const session = middleware((context, next) => { context.set(User, context.cookies.get("user")); return next(); });
    const server = serverWith({ post: ({ get, cookies, request }) => { seen(get(User), cookies.get("user"), request.headers.get("cookie"), request.headers.get("authorization")); } }, { crossSite: true }, [session]);
    const init = json({}, { cookie: "user=Ana", authorization: "Bearer x" });
    const foreign = await ask(server, "/api/notes", { ...init, headers: { ...init.headers, ...FOREIGN } });
    expect([foreign.status, foreign.headers.get("access-control-allow-origin"), foreign.headers.get("access-control-allow-credentials")]).toEqual([204, "*", null]);
    await ask(server, "/api/notes", init);
    expect(seen.mock.calls).toEqual([[null, null, null, null], ["Ana", "Ana", "user=Ana", "Bearer x"]]);
    const asked = await ask(server, "/api/notes", { method: "OPTIONS", headers: { ...FOREIGN, "access-control-request-headers": "content-type" } });
    expect([asked.status, asked.headers.get("access-control-allow-methods"), asked.headers.get("access-control-allow-headers")]).toEqual([204, "POST", "content-type"]);
  });
});

describe("middleware", () => {
  const session = middleware({ on: ["/account/**", "/api/notes/**"] }, ({ cookies, set }, next) => {
    const user = cookies.get("user");
    if (!user) redirect("/sign-in");
    set(User, user);
    return next();
  });
  const signedIn: Init = { headers: { cookie: "user=Ana" } };

  it("protects every way to write an address", async () => {
    const run = vi.fn(() => "secret");
    const server = serverWith({ get: run }, {}, [session]);
    for (const path of ["/account", "/account/", "/account//", "/account/index.html", "/account/photos", "/id/account", "/id//account/photos", "/account/a%2Fb", "/account?x=/about"]) {
      const answer = await ask(server, path);
      expect([answer.status, new URL(answer.headers.get("location") ?? "/", SITE).pathname.replace("/id", "")], path).toEqual([302, "/sign-in"]);
    }
    for (const path of ["/account/data.json", "/id/account/photos/data.json", "/account//data.json"]) {
      const text = await (await ask(server, path)).text();
      expect(text, path).toContain('"redirect":');
      expect(text, path).not.toContain('"data"');
    }
    for (const path of ["/api/notes", "/api/notes/1", "/api//notes/1", "/api/notes/"]) expect((await ask(server, path)).status, path).toBe(401);
    for (const path of ["//account", "//account//data.json", "//api//notes/1"]) expect((await ask(server, path)).status, path).toBe(308);
    expect(run).not.toHaveBeenCalled();
    // Written in another way it is no page and no route at all.
    for (const path of ["/%61ccount", "/ACCOUNT", "/api/%6eotes", "/%61pi/notes"]) expect([302, 401, 404], path).toContain((await ask(server, path)).status);
    expect(await (await ask(server, "/account", signedIn)).text()).toContain("user Ana");
    expect(await (await ask(server, "/", {})).text()).toContain("user null");
  });

  it("keeps what it found out apart for every request", async () => {
    const server = serverWith({}, {}, [session]);
    const pages = await Promise.all(["Ana", "Budi", "Cici"].map(async (user) => (await ask(server, "/account", { headers: { cookie: `user=${user}` } })).text()));
    expect(pages.map((html) => /user (\w+)/.exec(html)![1])).toEqual(["Ana", "Budi", "Cici"]);
  });

  it("runs in its order, around what comes after it, also when that says no", async () => {
    const order: string[] = [];
    const named = (name: string): Middleware => middleware(async (_, next) => {
      order.push(name);
      const answer = await next();
      order.push(`${name} after`);
      answer.headers.set(`X-${name}`, String(answer.status));
      return answer;
    });
    const answer = await ask(serverWith({}, {}, [named("a"), named("b"), session]), "/account");
    expect(order).toEqual(["a", "b", "b after", "a after"]);
    expect([answer.headers.get("x-a"), answer.headers.get("x-b")]).toEqual(["302", "302"]);
  });

  it("can answer by itself, also with something from fetch(), and its cookies go along", async () => {
    const closed = middleware(({ cookies }) => { cookies.set("seen", "1"); return new Response("Closed", { status: 503 }); });
    const answer = await ask(serverWith({}, {}, [middleware(async (_, next) => { const inner = await next(); inner.headers.set("X-A", "1"); return inner; }), closed]), "/");
    expect([answer.status, await answer.text(), answer.headers.getSetCookie().length, answer.headers.get("x-a"), answer.headers.get("cache-control")]).toEqual([503, "Closed", 1, "1", "private, no-cache"]);
    expect((await ask(serverWith({}, {}, [middleware(() => Response.redirect(`${SITE}/x`))]), "/")).status).toBe(302);
  });

  it("sends its cookies with a page and with a route", async () => {
    const roll = middleware(({ cookies }, next) => { cookies.set("session", "new"); return next(); });
    for (const path of ["/", "/api/notes", "/missing"]) expect((await ask(serverWith({ get: () => 1 }, {}, [roll]), path)).headers.getSetCookie(), path).toHaveLength(1);
  });

  it("shows the pages of the app for what is not there and for errors", async () => {
    const thrown = (run: MiddlewareHandler) => serverWith({}, {}, [middleware(run)]);
    const missing = await ask(thrown(() => notFound()), "/account");
    expect([missing.status, (await missing.text()).includes("Nothing here")]).toEqual([404, true]);
    const heard = vi.fn();
    const failed = await ask(thrown(() => { throw new Error("secret"); }), "/account", {}, heard);
    const html = await failed.text();
    expect([failed.status, html.includes("Our error screen"), html.includes("secret"), heard.mock.calls.length]).toEqual([500, true, false, 1]);
    for (const wrong of [(async () => undefined) as unknown as MiddlewareHandler, async (_: unknown, next: () => Promise<Response>) => { await next(); return next(); }]) {
      const complaints = vi.fn();
      expect((await ask(thrown(wrong), "/", {}, complaints)).status).toBe(500);
      expect(complaints.mock.calls[0][0].message).toMatch(/has to give back the answer|called next\(\) twice/);
    }
  });

  it("says when a cookie comes too late", async () => {
    const heard = vi.fn();
    await ask(serverWith({}, {}, [middleware(async ({ cookies }, next) => { const answer = await next(); cookies.set("a", "1"); return answer; })]), "/", {}, heard);
    expect(heard.mock.calls[0][0].message).toContain("Middleware sets cookies before next()");
  });
});

describe("where middleware runs", () => {
  it.each([
    ["/account/**", ["/account", "/account/a", "/account/a/b", "/%61ccount"], ["/", "/accounts", "/a/account"]],
    ["/shops/*", ["/shops/a"], ["/shops", "/shops/a/b"]], ["/shops/*/edit", ["/shops/a/edit"], ["/shops/a", "/shops/edit"]],
    ["/about", ["/about"], ["/about/a", "/"]], ["/**", ["/", "/a/b"], []], ["/", ["/"], ["/a"]],
  ])("%s", (pattern, yes, no) => {
    expect(yes.filter((path) => !covers(pattern, path))).toEqual([]);
    expect(no.filter((path) => covers(pattern, path))).toEqual([]);
  });
  it("is known for pages with a name in brackets", () => {
    expect(["/account/[id]", "/[a]/x"].map((page) => mayCover("/account/**", page))).toEqual([true, true]);
    expect(mayCover("/account/**", "/shops/[id]")).toBe(false);
  });
  it.each(["account", "/a/**/b", "/a*", "/***", "https://a.test/**"])("%s is refused", (on) => {
    expect(() => middleware({ on }, (_, next) => next())).toThrow("Middleware cannot be on");
  });
});

it("a file in src/api without a route says so", async () => {
  const heard = vi.fn();
  expect((await ask(createServer({ api: { "./api/x.ts": { get: () => 1 } } }), "/api/x", {}, heard)).status).toBe(500);
  expect(heard.mock.calls[0][0].message).toBe('./api/x.ts needs "export default apiRoute({ ... })".');
});

it("TypeScript knows that nothing runs after redirect() and notFound()", () => {
  const read = (name: string | null): number => { if (!name) redirect("/"); return name.length; };
  const find = (name: string | null): number => { if (!name) notFound(); return name.length; };
  expect([read("ab"), find("abc")]).toEqual([2, 3]);
});
