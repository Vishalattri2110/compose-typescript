import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { collectErrors } from "../src/dev/findings/caught-errors.ts";
import { createFindingStore, type Finding } from "../src/dev/findings/finding-store.ts";
import { watchWastedRuns, type WastedRuns } from "../src/dev/findings/wasted-runs.ts";
import { LaunchedEffect, flushSync, mutableStateOf, renderComposable, type Composition } from "../src/framework.ts";
import { Text } from "../src/ui/index.ts";

let app: Composition | null = null;
let wasted: WastedRuns | null = null;
let origin = "app";
beforeEach(() => {
  origin = "app";
  vi.spyOn(globalThis, "fetch").mockImplementation(((_url: unknown, init: RequestInit) => {
    const { calls = [], stacks = [] } = JSON.parse(String(init.body)) as { calls?: string[]; stacks?: string[] };
    const place = { file: "/app/src/page.ts", line: 7, column: 3, name: "src/page.ts:7:3", text: "" };
    return Promise.resolve(new Response(JSON.stringify({
      files: Object.fromEntries(calls.map((call) => [call.split(":")[0], { file: place.file, name: "src/page.ts", origin }])), calls: calls.map(() => ({ place, variable: null })), stacks: stacks.map(() => place),
    })));
  }) as typeof fetch);
});
afterEach(() => {
  wasted?.stop();
  app?.dispose();
  app = wasted = null;
  vi.restoreAllMocks();
});
/** A computer that is busy takes longer, and gets the same result. */
const PATIENCE = { timeout: 20_000, interval: 20 };
/** Comparing takes no time then, so the budget lasts. */
const standingStill = () => 0;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const finding = (more: Partial<Finding>): Finding => ({ id: "a", kind: "waste", cost: 0, words: "", place: null, ...more });

describe("the list of findings", () => {
  it("puts errors first and then what costs most, and replaces what has the same id", () => {
    const store = createFindingStore();
    const heard = vi.fn();
    const stop = store.onChange(heard);
    store.put(finding({ id: "cheap", cost: 1 }));
    store.put(finding({ id: "dear", cost: 9 }));
    store.put(finding({ id: "loop", kind: "loop" }));
    store.put(finding({ id: "error", kind: "error" }));
    store.put(finding({ id: "cheap", cost: 20 }));
    expect(store.all.map(({ id }) => id)).toEqual(["error", "loop", "cheap", "dear"]);
    expect(heard).toHaveBeenCalledTimes(5);
    stop();
    store.clear();
    expect([store.all.length, heard.mock.calls.length]).toEqual([0, 5]);
    for (let i = 0; i < 300; i++) store.put(finding({ id: String(i) }));
    expect(store.all).toHaveLength(100);
  });
});

describe("runs for nothing", () => {
  const turn = mutableStateOf(0);
  const Card = ({ tags, size }: { tags: { list: string[] }; size: number }) => Text(`${tags.list.length} ${size}`);
  const show = (size: (turn: number) => number) => {
    const Page = () => {
      const now = turn.value;
      Card({ tags: { list: ["a"] }, size: size(now) });
      LaunchedEffect({ deep: { list: [now > -1] } }, () => {});
    };
    app = renderComposable(document.createElement("div"), () => Page());
  };
  const change = (times: number) => {
    for (let i = 0; i < times; i++) {
      turn.value++;
      flushSync();
    }
  };

  it("are told with their number and what to do, once there are enough of them", async () => {
    const store = createFindingStore();
    wasted = watchWastedRuns(store, standingStill);
    show(() => 1);
    change(9);
    // The place is asked for as soon as there is something to tell.
    expect(fetch).not.toHaveBeenCalled();
    change(3);
    await vi.waitFor(() => expect(store.all).toHaveLength(1), PATIENCE);
    expect(store.all).toEqual([expect.objectContaining({
      kind: "waste", words: "Card ran 12 times for nothing: tags is another object with the same content.",
      advice: "Keep tags with remember(), or make it outside of the composable, and these runs go away.", place: expect.objectContaining({ line: 7 }),
    })]);
    const asked = vi.mocked(fetch).mock.calls.length;
    wasted.forget();
    store.clear();
    change(9);
    expect(vi.mocked(fetch).mock.calls.length).toBe(asked);
    expect(store.all).toEqual([]);
  });

  it("are only told later when comparing takes too long, and the number says that it may be higher", async () => {
    const store = createFindingStore();
    let time = 0;
    // Every look at the clock takes a millisecond, so the budget is gone after a few runs.
    wasted = watchWastedRuns(store, () => time++);
    show(() => 1);
    change(15);
    expect(fetch).not.toHaveBeenCalled();
    await vi.waitFor(() => {
      change(1);
      expect(store.all).toHaveLength(1);
    }, { ...PATIENCE, interval: 100 });
    expect(store.all[0].words).toMatch(/^Card ran at least \d+ times for nothing: tags is another object/);
  });

  it("are not those with another reason, and not those that the app cannot repair", async () => {
    const store = createFindingStore();
    wasted = watchWastedRuns(store, standingStill);
    show((now) => now);
    change(15);
    expect([store.all, vi.mocked(fetch).mock.calls.length]).toEqual([[], 0]);
    app!.dispose();
    origin = "package";
    show(() => 1);
    change(15);
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1), PATIENCE);
    await vi.mocked(fetch).mock.results[0].value;
    await wait(0);
    // Now it is known that nobody here can repair it, so nobody asks again.
    change(15);
    expect([store.all, vi.mocked(fetch).mock.calls.length]).toEqual([[], 1]);
  });
});

describe("errors", () => {
  it("are counted at once, get their place later, and are one when they are the same", async () => {
    const store = createFindingStore();
    const forget = collectErrors(store);
    const places: (string | null)[] = [];
    store.onChange(() => places.push(store.all[0]?.place?.name ?? null));
    const error = new TypeError("no such thing\nmore about it");
    dispatchEvent(new ErrorEvent("error", { error }));
    dispatchEvent(new ErrorEvent("error", { error }));
    dispatchEvent(new ErrorEvent("error", { error: Object.assign(new Error("not ours"), { stack: "at chrome-extension://abc/x.js:1:1" }) }));
    await vi.waitFor(() => expect(places).toEqual([null, "src/page.ts:7:3"]), PATIENCE);
    expect(store.all).toEqual([expect.objectContaining({ kind: "error", words: "TypeError: no such thing" })]);
    forget();
    store.clear();
    dispatchEvent(new ErrorEvent("error", { error }));
    await vi.waitFor(() => expect(store.all).toHaveLength(1), PATIENCE);
  });

  it("has one for a page that the server could not load, also when nothing is on it", async () => {
    const data = document.body.appendChild(Object.assign(document.createElement("script"), { id: "compose-typescript-data", type: "application/json", textContent: '{"status":500}' }));
    const store = createFindingStore();
    collectErrors(store);
    await vi.waitFor(() => expect(store.all).toHaveLength(1), PATIENCE);
    data.remove();
    expect(store.all).toEqual([expect.objectContaining({ words: "The server could not load this page.", place: null })]);
  });
});
