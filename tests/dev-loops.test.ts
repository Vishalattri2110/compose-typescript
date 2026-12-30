import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loopOf, watchEndlessLoops } from "../src/dev/findings/endless-loops.ts";
import { createFindingStore } from "../src/dev/findings/finding-store.ts";
import { describeLoop, loopWords, type KnownPlaces } from "../src/dev/findings/loop-words.ts";
import type { LoopStep } from "../src/dev/findings/loop-trace.ts";
import { watchRepeatedWork, type RepeatedWork } from "../src/dev/findings/repeated-work.ts";
import { LaunchedEffect, SideEffect, ViewModel, derivedStateOf, flushSync, mutableStateOf, remember, rememberViewModel, renderComposable, type Composition } from "../src/framework.ts";
import { Text } from "../src/ui/index.ts";
// @ts-expect-error plain JS module
import { helpFor } from "../plugin/error-help.js";

let app: Composition | null = null;
let stop: (() => void) | null = null;
/** Every line of this file is one of the app, unless a test says otherwise. */
let hasPlaces = true;
beforeEach(() => {
  hasPlaces = true;
  vi.spyOn(globalThis, "fetch").mockImplementation(((_url: unknown, init: RequestInit) => {
    const { calls = [], stacks = [] } = JSON.parse(String(init.body)) as { calls?: string[]; stacks?: string[] };
    return Promise.resolve(new Response(JSON.stringify({
      files: {}, calls: calls.map(() => ({ place: null, variable: "total" })),
      stacks: stacks.map((stack) => (hasPlaces && stack.includes("dev-loops.test.ts") ? { file: "/app/cart.ts", line: 12, column: 1, name: "src/cart.ts:12:1", text: "" } : null)),
    })));
  }) as typeof fetch);
});
afterEach(() => {
  app?.dispose();
  stop?.();
  app = stop = null;
  vi.restoreAllMocks();
});
const show = (content: () => void) => { app = renderComposable(document.createElement("div"), content); };
/** A computer that is busy takes longer, and gets the same result. */
const PATIENCE = { timeout: 20_000, interval: 20 };
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const messageOf = (work: () => void): string => {
  try {
    work();
  } catch (error) {
    return (error as Error).message;
  }
  return "nothing was thrown";
};

describe("recomposition that does not stop", () => {
  it("names the composable that writes what it reads, and the lines once the server has told them", async () => {
    stop = watchEndlessLoops();
    const isOn = mutableStateOf(false);
    const CartPage = () => {
      const total = remember(() => mutableStateOf(0));
      Text(String(total.value));
      if (isOn.value) total.value++;
    };
    show(() => CartPage());
    isOn.value = true;
    const message = messageOf(flushSync);
    expect(message).toBe("Recomposition does not stop. CartPage writes a state, and reads it.");
    const loop = loopOf(message)!;
    expect(loop.start).toBe("Recomposition does not stop. ");
    const { words, place } = await describeLoop(loop.steps);
    expect(words).toBe("CartPage writes `total` in line 12, and reads it in line 12 of src/cart.ts.");
    expect(place?.line).toBe(12);
    expect(loopOf("another error")).toBeNull();
  });

  it("follows the way through several composables, effects, and derived states", () => {
    stop = watchEndlessLoops();
    class Numbers extends ViewModel {
      readonly left = mutableStateOf(0);
      readonly right = mutableStateOf(0);
      readonly double = derivedStateOf(() => this.right.value * 2);
    }
    const isOn = mutableStateOf(false);
    const Left = ({ numbers }: { numbers: Numbers }) => {
      const now = numbers.double.value;
      LaunchedEffect(now, () => { if (isOn.value) numbers.left.value = now + 1; });
    };
    const Right = ({ numbers }: { numbers: Numbers }) => {
      const now = numbers.left.value;
      LaunchedEffect(now, () => { if (isOn.value) numbers.right.value = now + 1; });
    };
    let numbers!: Numbers;
    const Page = () => {
      numbers = rememberViewModel(() => new Numbers());
      Left({ numbers });
      Right({ numbers });
    };
    show(() => Page());
    isOn.value = true;
    numbers.left.value = 5;
    const message = messageOf(flushSync);
    expect(message).toContain("LaunchedEffect in Left writes `left`, and Right reads it");
    expect(message).toContain("LaunchedEffect in Right writes `double`, and Left reads it");
    expect(message.match(/writes/g)).toHaveLength(2);
    expect(helpFor(message)).toContain("out of its keys");
    expect(helpFor("Recomposition does not stop. CartPage writes a state, and reads it.")).toContain("in an event handler");
  });

  it("says what it said before when nobody watches", () => {
    const n = mutableStateOf(0);
    const Page = () => { Text(String(n.value)); if (n.value) n.value++; };
    show(() => Page());
    n.value = 1;
    expect(messageOf(flushSync)).toBe("Recomposition does not stop. State is probably changed directly inside a composable.");
  });

  it("puts the file at each line when there are several, and finds the name in the line", () => {
    const around = (name: string) => [{ name, file: null, isHot: false }];
    const step: LoopStep = { writer: around("A"), home: null, writtenAt: "w", reader: around("B"), readAt: "r" };
    const place = (name: string, line: number, text: string) => ({ file: name, line, column: 1, name: `${name}:${line}:1`, text });
    const known: KnownPlaces = { files: {}, variables: new Map(), places: new Map([["w", place("a.ts", 3, "if (x) cart.sum.value += 1;")], ["r", place("b.ts", 4, "")]]) };
    expect(loopWords([step], known)).toBe("A writes `sum` in a.ts:3, and B reads it in b.ts:4.");
    expect(loopWords([{ ...step, writer: null }], known)).toBe("`sum` is written in a.ts:3, and B reads it in b.ts:4.");
    expect(loopWords([])).toBe("");
  });
});

describe("work that starts itself again after every frame", () => {
  let time = 0;
  const watch = () => {
    const store = createFindingStore();
    const work: RepeatedWork = watchRepeatedWork(store, () => (time += 30), PATIENCE.timeout);
    stop = work.stop;
    return { store, work };
  };

  it("finds an effect that changes its own key, tells it once, and lets it go on", async () => {
    const { store, work } = watch();
    let starts = 0;
    const SlowPage = () => {
      const width = remember(() => mutableStateOf(0));
      LaunchedEffect(width.value, () => {
        starts++;
        setTimeout(() => { width.value++; }, 1);
      });
    };
    show(() => SlowPage());
    await vi.waitFor(() => expect(store.all).toHaveLength(1), PATIENCE);
    expect(store.all[0]).toMatchObject({ kind: "loop", place: { line: 12 }, advice: expect.stringContaining("out of its keys") });
    expect(store.all[0].words).toMatch(/^LaunchedEffect in SlowPage starts itself again and again, \d+ times in two seconds\. It writes `total` in line 12, and SlowPage reads it in line 12 of src\/cart\.ts\.$/);
    const before = starts;
    await vi.waitFor(() => expect(starts).toBeGreaterThan(before), PATIENCE);
    store.clear();
    const told = starts;
    await vi.waitFor(() => expect(starts).toBeGreaterThan(told + 100), PATIENCE);
    expect(store.all).toEqual([]);
    expect(setTimeout.toString()).not.toContain("postMessage");
    work.forget();
  });

  it("finds a SideEffect that causes the next run", async () => {
    const { store } = watch();
    const SidePage = () => {
      const width = remember(() => mutableStateOf(0));
      Text(String(width.value));
      SideEffect(() => { setTimeout(() => { width.value++; }, 1); });
    };
    show(() => SidePage());
    await vi.waitFor(() => expect(store.all).toHaveLength(1), PATIENCE);
    expect(store.all[0].words).toContain("SideEffect in SidePage starts itself again and again");
  });

  it("leaves clocks and animations alone", async () => {
    const { store } = watch();
    const frame = mutableStateOf(0);
    const moved = mutableStateOf(0);
    const seen: number[] = [];
    const Ticker = () => {
      LaunchedEffect("start", ({ signal }) => {
        const tick = () => {
          if (signal.aborted) return;
          frame.value++;
          setTimeout(tick, 1);
        };
        tick();
      });
      Text(String(frame.value));
      SideEffect(() => { seen.push(frame.value); });
    };
    show(() => Ticker());
    await vi.waitFor(() => expect(seen.length).toBeGreaterThan(150), PATIENCE);
    expect(store.all).toEqual([]);
    app!.dispose();
    // An effect with a key that the framework animates: no line of the app changes it.
    hasPlaces = false;
    let starts = 0;
    const Animated = () => { LaunchedEffect(moved.value, () => { starts++; }); };
    show(() => Animated());
    const timer = setInterval(() => { moved.value++; }, 1);
    await vi.waitFor(() => expect(starts).toBeGreaterThan(150), PATIENCE);
    clearInterval(timer);
    await wait(20);
    expect(store.all).toEqual([]);
  });
});
