import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFindingStore, type FindingStore } from "../src/dev/findings/finding-store.ts";
import type { ClientCall } from "../src/dev/network/client-calls.ts";
import { isPretendedFailure, pretendHeaders, setPretendRules } from "../src/dev/network/pretend.ts";
import { valueBehind, partSizes, traceParts } from "../src/dev/network/unread-parts.ts";
import { watchNetwork, withoutPretended, type NetworkWatch } from "../src/dev/network/watch-network.ts";
import { seeValue } from "../src/dev/panel/values.ts";
import { renderComposable, type Composition } from "../src/framework.ts";
import { bearerToken, createHttpClient, createRealtimeClient, HttpError, type HttpClientConfig } from "../src/network/index.ts";
import { ViewModel, rememberViewModel } from "../src/viewmodel/index.ts";

type Fetch = NonNullable<HttpClientConfig["fetch"]>;
const json = (body: unknown, init: ResponseInit = {}) => new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" }, ...init });
const wait = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));
const clientWith = (fetch: Fetch, more: Partial<HttpClientConfig> = {}) => createHttpClient({ baseUrl: "/api", retryDelayMillis: 1, fetch, ...more });

let findings: FindingStore;
let network: NetworkWatch;
let app: Composition | null = null;
beforeEach(() => {
  sessionStorage.clear();
  const place = { file: "/app/src/page.ts", line: 7, column: 3, name: "src/page.ts:7:3", text: "" };
  vi.spyOn(globalThis, "fetch").mockImplementation(((_: unknown, init?: RequestInit) => {
    const { stacks = [] } = JSON.parse(String(init?.body ?? "{}")) as { stacks?: string[] };
    return Promise.resolve(json({ files: {}, calls: [], definitions: [], stacks: stacks.map(() => place) }));
  }) as typeof fetch);
  findings = createFindingStore();
  network = watchNetwork(findings);
});
afterEach(() => {
  setPretendRules([]);
  network.stop();
  app?.dispose();
  app = null;
  vi.restoreAllMocks();
});
const last = (): ClientCall => network.calls.all.at(-1)!;

describe("requests of the client", () => {
  it("notes every try and what interceptors changed, with secrets covered", async () => {
    let count = 0;
    const http = clientWith(async () => (++count < 3 ? json({}, { status: 503 }) : json([1])), { interceptors: [(request, next) => next({ ...request, headers: { ...request.headers, "X-Trace": "t1" } }), bearerToken({ token: () => "abc" })] });
    await http.get("/news");
    const { attempts, sent, outcome, source, isAnswerChanged } = last();
    expect([attempts, sent.map(({ attempt, status }) => [attempt, status]), outcome, source, isAnswerChanged]).toEqual([3, [[1, 503], [2, 503], [3, 200]], "done", "network", false]);
    expect(sent[0].changes).toEqual(["Added the header X-Trace: t1", "Added the header Authorization: [covered]"]);
  });

  it("tells an interceptor that sends again from a new try", async () => {
    let token = "old";
    const http = clientWith(async (_, { headers }) => ((headers as Record<string, string>).Authorization === "Bearer new" ? json(1) : json({}, { status: 401 })), { interceptors: [bearerToken({ token: () => token, refresh: async () => (token = "new") })] });
    await http.get("/me");
    expect([last().attempts, last().sent.map(({ attempt, status }) => [attempt, status])]).toEqual([1, [[1, 401], [1, 200]]]);
  });

  it("says when the answer came from the cache, or from another request", async () => {
    const fetch = vi.fn<Fetch>(async () => json([1]));
    const http = clientWith(fetch);
    const cache = { ttlMillis: 1000 };
    await Promise.all([http.get("/a", { cache }), http.get("/a", { cache })]);
    await http.get("/a", { cache });
    expect(network.calls.all.map(({ source }) => source)).toEqual(["network", "shared", "cache"]);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("leaves errors as they are, also for whoever looks for unhandled ones", async () => {
    const http = clientWith(async () => json({ why: "x" }, { status: 404 }));
    const error = await http.get("/gone").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HttpError);
    expect([(error as HttpError).body, last().outcome]).toEqual([{ why: "x" }, "failed"]);
    const left = new AbortController();
    const asked = clientWith((_, { signal }) => new Promise((_resolve, reject) => signal!.addEventListener("abort", () => reject(signal!.reason)))).get("/slow", { signal: left.signal });
    left.abort(new Error("left"));
    await expect(asked).rejects.toThrow("left");
    expect(last().outcome).toBe("cancelled");
  });

  it("knows the ViewModel and the line that asked", async () => {
    const http = clientWith(async () => json([]));
    class NewsViewModel extends ViewModel {
      load() { this.viewModelScope.launch(async (signal) => { await http.get("/news", { signal }); }); }
    }
    let vm!: NewsViewModel;
    app = renderComposable(document.createElement("div"), () => { vm = rememberViewModel(() => new NewsViewModel()); });
    vm.load();
    await wait(5);
    expect([last().viewModel, last().stack()]).toEqual(["NewsViewModel", expect.stringContaining("dev-network-client.test.ts")]);
    await http.get("/alone");
    expect(last().viewModel).toBeNull();
  });

  it("stops with the tools", async () => {
    network.stop();
    await clientWith(async () => json([])).get("/a");
    expect(network.calls.all).toEqual([]);
  });
});

describe("pretending", () => {
  it("makes a request fail, be offline, slow, or come back empty", async () => {
    const fetch = vi.fn<Fetch>(async () => json({ items: [1, 2], total: 2 }));
    const http = clientWith(fetch, { retries: 0 });
    setPretendRules([{ kind: "failed", address: "/api/news" }]);
    await expect(http.get("/news")).rejects.toMatchObject({ kind: "status", status: 500 });
    expect(last().pretended).toBe("status 500");
    await expect(http.get("/other")).resolves.toEqual({ items: [1, 2], total: 2 });
    setPretendRules([{ kind: "offline", address: null }]);
    await expect(http.post("/news", {})).rejects.toMatchObject({ kind: "network" });
    expect(fetch).toHaveBeenCalledTimes(1);
    setPretendRules([{ kind: "empty", address: null }]);
    await expect(http.get("/news")).resolves.toEqual({ items: [], total: 2 });
    // The answer to a change is no list to look at.
    await expect(http.post("/news", {})).resolves.toEqual({ items: [1, 2], total: 2 });
    setPretendRules([{ kind: "slow", address: null, ms: 60 }]);
    const from = performance.now();
    await http.get("/news");
    expect(performance.now() - from).toBeGreaterThanOrEqual(55);
  });

  it("respects the time limit and whoever cancels", async () => {
    setPretendRules([{ kind: "slow", address: null, ms: 5000 }]);
    await expect(clientWith(async () => json(1), { retries: 0, timeoutMillis: 20 }).get("/a")).rejects.toMatchObject({ kind: "timeout" });
  });

  it("is neither hidden by the cache nor kept in it", async () => {
    const http = clientWith(async () => json([1]), { retries: 0 });
    const cache = { ttlMillis: 10_000 };
    await http.get("/a", { cache });
    setPretendRules([{ kind: "empty", address: null }]);
    await expect(http.get("/a", { cache })).resolves.toEqual([]);
    await expect(http.get("/b", { cache })).resolves.toEqual([]);
    setPretendRules([]);
    await expect(http.get("/a", { cache })).resolves.toEqual([1]);
    await expect(http.get("/b", { cache })).resolves.toEqual([1]);
  });

  it("is on the page while it is on, and can be stopped there", () => {
    const find = () => document.querySelector("compose-typescript-pretend");
    expect(find()).toBeNull();
    setPretendRules([{ kind: "offline", address: "/x" }]);
    expect(find()).not.toBeNull();
    expect(sessionStorage.length).toBe(1);
    expect(Object.keys(pretendHeaders())).toHaveLength(1);
    setPretendRules([]);
    expect([find(), sessionStorage.length, pretendHeaders()]).toEqual([null, 0, {}]);
  });

  it("does not report what was wanted as an error", () => {
    const quiet = withoutPretended(findings);
    const error = { id: "e", kind: "error" as const, cost: 0, words: "The server could not load this page.", place: null };
    quiet.put(error);
    expect(findings.all).toHaveLength(1);
    findings.clear();
    setPretendRules([{ kind: "failed", address: null }]);
    quiet.put(error);
    expect(findings.all).toHaveLength(0);
    expect(isPretendedFailure("x is not a function")).toBe(false);
  });
});

describe("findings about requests", () => {
  const slowly: Fetch = async (url) => { await wait(15); return json(url.endsWith("/user") ? { id: 7 } : [{ id: 1 }]); };

  it("reports the same request twice at once, and only then", async () => {
    const http = clientWith(slowly);
    await http.get("/a");
    await http.get("/a");
    await wait(5);
    expect(findings.all).toEqual([]);
    await Promise.all([http.get("/a"), http.get("/a")]);
    await wait(5);
    expect(findings.all).toMatchObject([{ kind: "waste", words: "GET /api/a was asked twice at the same time.", place: { name: "src/page.ts:7:3" } }]);
  });

  it("reports a request that waits for one that it does not need", async () => {
    const http = clientWith(slowly);
    const one = new AbortController();
    await http.get("/user", { signal: one.signal });
    await http.get("/posts/7", { signal: one.signal });
    await wait(5);
    expect(findings.all).toEqual([]);
    const { signal } = new AbortController();
    await http.get("/user", { signal });
    await http.get("/weather", { signal });
    await wait(5);
    expect(findings.all.map(({ words }) => words)).toEqual(["GET /api/weather waited for GET /api/user, and probably did not have to."]);
  });
});

describe("realtime messages", () => {
  it("are noted in both directions, also those that went nowhere", () => {
    const socket = { url: "ws://a.test/ws", send: vi.fn(), close: vi.fn() } as unknown as WebSocket;
    const client = createRealtimeClient({ url: "/ws", createSocket: () => socket });
    client.send({ type: "early" });
    client.connect();
    socket.onopen!({} as Event);
    socket.onmessage!({ data: '{"type":"hi"}' } as MessageEvent);
    client.send({ type: "typing" });
    expect(network.realtime.all.map(({ kind, text }) => [kind, text])).toEqual([["dropped", '{"type":"early"}'], ["opened", undefined], ["in", '{"type":"hi"}'], ["out", '{"type":"typing"}']]);
  });
});

describe("what nobody has read", () => {
  it("is known per field, also inside of lists, and leaves the data as it was", () => {
    const data = JSON.parse('{"title":"T","posts":[{"id":1,"body":"long"},{"id":2,"body":"long"}],"user":{"name":"A","age":3}}') as { title: string; posts: { id: number; body: string }[]; user: { name: string } };
    const trace = traceParts(data);
    expect(trace.unread()).toEqual(["title", "posts", "user"]);
    expect(data.posts.map(({ id }) => id)).toEqual([1, 2]);
    expect(data.user.name).toBe("A");
    expect(trace.unread().sort()).toEqual(["posts[].body", "title", "user.age"]);
    // What was read is an ordinary field again.
    expect(Object.getOwnPropertyDescriptor(data.posts[0], "id")).toEqual({ value: 1, writable: true, enumerable: true, configurable: true });
    data.posts[0].body = "new";
    expect(data.posts[0].body).toBe("new");
    expect(structuredClone(data)).toEqual({ title: "T", posts: [{ id: 1, body: "new" }, { id: 2, body: "long" }], user: { name: "A", age: 3 } });
    expect(trace.unread()).toEqual([]);
  });

  it("does not fail for data that the app froze", () => {
    const data = { a: 1 };
    traceParts(data);
    Object.freeze(data);
    expect([data.a, data.a]).toEqual([1, 1]);
  });

  it("can be shown by the panel without being read", () => {
    const data = { title: "T", list: [1] };
    const trace = traceParts(data);
    expect(seeValue(data).text).toBe('{ title: "T", list: 1 item }');
    expect(seeValue(data).fields().map(({ name, value, isGetter }) => [name, value, isGetter])).toEqual([["title", "T", undefined], ["list", [1], undefined]]);
    expect(trace.unread()).toEqual(["title", "list"]);
    expect(valueBehind(() => 1)).toBeNull();
  });

  it("is measured as it is in the HTML", () => {
    const sizes = partSizes({ a: "<", list: [{ b: "xx" }, { b: "é" }] });
    expect(sizes.get("a")).toBe('"a":"\\u003c",'.length);
    expect(sizes.get("list[].b")).toBe('"b":"xx",'.length + '"b":"é",'.length + 1);
  });
});
