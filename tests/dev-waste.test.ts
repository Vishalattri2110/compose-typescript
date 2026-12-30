import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAppPlaces } from "../src/dev/findings/app-places.ts";
import { createFindingStore, type FindingStore } from "../src/dev/findings/finding-store.ts";
import { watchGrowingState } from "../src/dev/findings/growing-state.ts";
import { watchHighReads } from "../src/dev/findings/high-reads.ts";
import { watchMissingKeys } from "../src/dev/findings/missing-keys.ts";
import { flushSync, key, mutableStateListOf, mutableStateMapOf, mutableStateOf, renderComposable, type Composition } from "../src/framework.ts";
import { Text } from "../src/ui/index.ts";
import { PATIENCE, answerLikeDevServer } from "./dev-server-answers.ts";

let app: Composition;
let stop: () => void;
let store: FindingStore;
/** Looking takes no time then, so the budget lasts. */
const standingStill = () => 0;
beforeEach(() => {
  store = createFindingStore();
  answerLikeDevServer();
});
afterEach(() => {
  stop();
  app.dispose();
  vi.restoreAllMocks();
});
const show = (content: () => void) => { app = renderComposable(document.createElement("div"), content); };
const words = () => store.all.map((finding) => finding.words);
/** Until everything that was asked before has been answered. */
const settled = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };

describe("a state that is read too high up", () => {
  const count = mutableStateOf(0);
  const Item = ({ id }: { id: number }) => Text(String(id));
  const Counter = ({ value }: { value: number }) => Text(String(value));
  const Other = ({ value }: { value: number }) => Text(String(value));
  const change = (times: number) => {
    for (let i = 0; i < times; i++) {
      count.value++;
      flushSync();
    }
  };
  const items = (many: number) => { for (let id = 0; id < many; id++) { const own = id; key(own, () => Item({ id: own })); } };

  it("is told with the only child that needs it", async () => {
    stop = watchHighReads(store, standingStill, createAppPlaces()).stop;
    const Page = () => {
      Counter({ value: count.value });
      items(220);
    };
    show(() => Page());
    change(10);
    await vi.waitFor(() => expect(store.all).toHaveLength(1), PATIENCE);
    expect(words()[0]).toMatch(/^Page reads .+, and only Counter needs it\. 220 others are asked every time, 10 times so far\.$/);
    expect(store.all[0].place?.line).toBe(7);
  });

  it("is told when nothing in it changes", async () => {
    stop = watchHighReads(store, standingStill, createAppPlaces()).stop;
    const Page = () => {
      if (count.value > 1e6) Text("many");
      items(220);
    };
    show(() => Page());
    change(10);
    await vi.waitFor(() => expect(store.all).toHaveLength(1), PATIENCE);
    expect(store.all[0].advice).toContain("derivedStateOf()");
  });

  it("goes away when another child turns out to need it", async () => {
    stop = watchHighReads(store, standingStill, createAppPlaces()).stop;
    const Page = () => {
      Counter({ value: count.value });
      Other({ value: Math.floor(count.value / 1000) });
      items(220);
    };
    count.value = 0;
    show(() => Page());
    change(10);
    await vi.waitFor(() => expect(store.all).toHaveLength(1), PATIENCE);
    count.value = 5000;
    flushSync();
    expect(store.all).toEqual([]);
  });

  it("is fine with few children, and when the state is read below", () => {
    const watch = watchHighReads(store, standingStill, createAppPlaces());
    ({ stop } = watch);
    const Page = () => {
      Counter({ value: count.value });
      items(20);
    };
    const Own = () => Text(String(count.value));
    const Wide = () => {
      Own();
      items(220);
    };
    show(() => { Page(); Wide(); });
    change(12);
    // The place is asked for before anything is told.
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("rows without key()", () => {
  interface Post { id: number }
  const Card = ({ post, index }: { post: Post; index: number }) => Text(`${index} ${post.id}`);
  const posts = (from: number, count: number): Post[] => Array.from({ length: count }, (_, i) => ({ id: from + i }));

  it("are told when an entry comes in front of others, and not when it comes last", async () => {
    stop = watchMissingKeys(store, createAppPlaces(), standingStill).stop;
    const list = mutableStateListOf<Post>(...posts(0, 8));
    const Feed = () => list.forEach((post, index) => Card({ post, index }));
    show(() => Feed());
    list.push(...posts(100, 2));
    flushSync();
    await settled();
    expect(fetch).not.toHaveBeenCalled();
    list.unshift(...posts(200, 1));
    flushSync();
    await vi.waitFor(() => expect(store.all).toHaveLength(1), PATIENCE);
    expect(words()[0]).toBe("Card is called in a loop without key(). An entry came or went, and 9 rows after it ran again with what their neighbor had.");
  });

  it("are not told when they have one, and when they only got new content", async () => {
    stop = watchMissingKeys(store, createAppPlaces(), standingStill).stop;
    const list = mutableStateListOf<Post>(...posts(0, 8));
    const Feed = () => {
      list.forEach((post, index) => key(post.id, () => Card({ post, index })));
      list.slice(0, 0);
    };
    const still = mutableStateListOf<Post>(...posts(0, 8));
    const Table = () => still.forEach((post, index) => Card({ post, index }));
    show(() => { Feed(); Table(); });
    list.unshift(...posts(200, 1));
    still.replaceAll(still.map((post) => ({ id: post.id + 50 })));
    flushSync();
    await settled();
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("a state that only grows", () => {
  it("is told for lists, maps, and lists in a state, and not for one that lets go of something", async () => {
    stop = watchGrowingState(store, createAppPlaces()).stop;
    show(() => {});
    const asked = () => vi.mocked(fetch).mock.calls.length;
    const recent = mutableStateListOf<number>();
    for (let i = 0; i < 1500; i++) {
      recent.push(i);
      if (recent.length > 900) recent.splice(0, 500);
    }
    const loaded = mutableStateListOf<number>();
    for (let i = 0; i < 60; i++) loaded.push(...Array.from({ length: 50 }, (_, n) => n));
    expect(asked()).toBe(0);
    const lines = mutableStateListOf<number>();
    for (let i = 0; i < 1000; i++) lines.push(i);
    expect(asked()).toBe(1);
    await vi.waitFor(() => expect(words()).toEqual(["A state only gets larger: 1000 entries after 999 changes, and none was ever taken out."]), PATIENCE);
    lines.pop();
    expect(words()).toEqual([]);
    const cache = mutableStateMapOf<number, number>();
    for (let i = 0; i < 1000; i++) cache.set(i, i);
    const all = mutableStateOf<number[]>([]);
    for (let i = 0; i < 1000; i++) all.value = [...all.value, i];
    expect(asked()).toBeGreaterThan(1);
  });
});
