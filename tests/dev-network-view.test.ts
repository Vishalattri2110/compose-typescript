import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFindingStore } from "../src/dev/findings/finding-store.ts";
import { setPretendRules, pretendRules } from "../src/dev/network/pretend.ts";
import type { ServerRequest } from "../src/dev/network/server-requests.ts";
import { watchNetwork, type NetworkWatch } from "../src/dev/network/watch-network.ts";
import { keepLines } from "../src/dev/panel/kept-lines.ts";
import { createPanel, type DevPanel } from "../src/dev/panel/panel.ts";
import { createHttpClient } from "../src/network/index.ts";

const json = (body: unknown, init: ResponseInit = {}) => new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" }, ...init });
const place = { file: "/app/src/news.ts", line: 7, column: 3, name: "src/news.ts:7:3" };
const REQUEST: ServerRequest = {
  id: 1, version: 1, at: Date.now(), kind: "page", method: "GET", path: "/news", page: "/news", file: "pages/news.ts", ms: 80, status: 200, pretended: null, error: null, hints: [],
  parts: [{ name: "load()", file: "pages/news.ts", ms: 60, error: null, leaves: null }],
  fetches: [{ method: "GET", url: "https://api.test/posts", at: 1, ms: 30, status: 200, error: null, headers: { authorization: "[covered]" }, size: 900, answer: [{ id: 1 }], places: [place] }],
};

let network: NetworkWatch;
let panel: DevPanel;
/** Requests to the app itself. */
let sent: [string, RequestInit | undefined][];
const wait = (ms = 220) => new Promise((resolve) => setTimeout(resolve, ms));
const root = () => panel.root.querySelector<HTMLElement>("#view-network")!;
const button = (name: string) => [...root().querySelectorAll<HTMLElement>("button")].find((each) => (each.getAttribute("aria-label") ?? each.textContent) === name && !each.closest("[hidden]"))!;
const text = () => [...root().children].filter((part) => !(part as HTMLElement).hidden && part.localName !== "style").map((part) => part.textContent).join(" ");
const field = <T extends HTMLElement>(label: string) => [...root().querySelectorAll<T>("input, select, textarea")].find((each) => (each.getAttribute("aria-label") ?? each.closest("label")?.firstChild?.textContent) === label)!;
const submit = (form: string) => root().querySelector(form)!.dispatchEvent(new Event("submit", { cancelable: true }));

beforeEach(async () => {
  localStorage.clear();
  sessionStorage.clear();
  sent = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(((url: string, init?: RequestInit) => {
    if (url.endsWith("/network")) return Promise.resolve(json({ start: "a", version: 1, requests: [REQUEST], ...(String(init!.body).includes('"api"') && { api: [{ pattern: "/api/notes/[id]", file: "src/api/notes/[id].ts", methods: ["GET", "PUT"] }] }) }));
    if (url.endsWith("/inspect")) {
      const { chains = [], stacks = [] } = JSON.parse(String(init!.body)) as Record<string, string[]>;
      return Promise.resolve(json({ files: {}, calls: [], definitions: [], stacks: stacks.map(() => place), locals: [], chains: chains.map(() => [place]) }));
    }
    sent.push([url, init]);
    return Promise.resolve(json({ id: 7, token: "answer-secret" }));
  }) as typeof fetch);
  network = watchNetwork(createFindingStore());
  panel = createPanel({ lines: keepLines(), network, onOpenChange: () => {} });
  panel.toggle({ takeFocus: false });
  panel.openTab("network");
  await wait();
});
afterEach(() => {
  setPretendRules([]);
  panel.close();
  network.stop();
  document.querySelector("compose-typescript-panel")?.remove();
  vi.restoreAllMocks();
});

describe("the tab Network", () => {
  it("shows requests of both sides, with who asked and what the server fetched", async () => {
    await createHttpClient({ baseUrl: "https://api.test", fetch: async () => json({}, { status: 404 }) }).get("/x", { query: { token: "url-secret" } }).catch(() => {});
    await wait();
    expect(text()).toContain("GET https://api.test/x?token=[covered]");
    expect(text()).not.toContain("url-secret");
    button("GET https://api.test/x?token=[covered]").click();
    await wait();
    expect(text()).toContain("news.ts:7");
    expect(text()).toContain("Try 1: 404");
    button("GET /news").click();
    expect(text()).toMatch(/load\(\) of pages\/news\.ts: 60\.0 ms.*Asked with fetch\(\): 1.*https:\/\/api\.test\/posts/);
  });

  it("leaves rows alone while nothing changes, so that a click is not lost", async () => {
    const row = button("GET /news");
    panel.openTab("network");
    expect(row.isConnected).toBe(true);
    network.server.clear();
    await wait();
    expect(row.isConnected).toBe(false);
  });

  it("switches pretending on for one address or for all, and off again", async () => {
    field<HTMLSelectElement>("What to pretend").value = "failed";
    field<HTMLInputElement>("For which address. Empty: all requests").value = "api/news";
    submit(".pretend form");
    submit(".pretend form");
    expect(pretendRules()).toEqual([{ kind: "failed", address: "/api/news" }, { kind: "failed", address: null }]);
    expect(text()).toContain("/api/news: status 500");
    button("Stop: /api/news: status 500").click();
    expect(pretendRules()).toEqual([{ kind: "failed", address: null }]);
    button("Stop: All requests: status 500").click();
    expect(pretendRules()).toEqual([]);
  });

  it("sends a request to a route of src/api, from the page itself", async () => {
    button("Try the API").click();
    await wait();
    submit(".form");
    expect(root().querySelector("[role=alert]")!.textContent).toBe("[id] needs a value.");
    expect(sent).toEqual([]);
    field<HTMLInputElement>("[id]").value = "a/7";
    field<HTMLInputElement>("Query").value = "?full=1";
    submit(".form");
    await wait();
    expect(sent.map(([url, init]) => [url, init!.method, init!.body])).toEqual([["/api/notes/a%2F7?full=1", "GET", undefined]]);
    expect(root().querySelector(".answer")!.textContent).toContain("200");
    expect(root().querySelector(".answer")!.textContent).toContain("[covered]");
    expect(root().querySelector(".answer")!.textContent).not.toContain("answer-secret");
    const method = field<HTMLSelectElement>("Method");
    method.value = "PUT";
    method.dispatchEvent(new Event("change"));
    const body = field<HTMLTextAreaElement>("JSON to send");
    body.value = "{ text }";
    submit(".form");
    expect(body.getAttribute("aria-invalid")).toBe("true");
    expect(sent).toHaveLength(1);
  });

  it("shows messages with their secrets covered", async () => {
    network.realtime.add({ kind: "in", url: "wss://a.test/ws?token=url-secret", text: '{"type":"said","password":"message-secret"}' });
    network.realtime.add({ kind: "opened", url: "wss://a.test/ws?token=url-secret" });
    button("Realtime").click();
    await wait();
    expect(text()).toMatch(/Opened.*wss:\/\/a\.test\/ws\?token=\[covered\].*Received.*said/);
    expect(text()).not.toMatch(/(url|message)-secret/);
  });
});
