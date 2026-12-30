import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFindingStore } from "../src/dev/findings/finding-store.ts";
import { watchKeptObjects } from "../src/dev/findings/kept-objects.ts";
import { watchMemory, type MemoryWatch } from "../src/dev/findings/memory.ts";
import { appPlaces } from "../src/dev/findings/app-places.ts";
import { visitNow, watchStartedWork, type StartedWorkWatch } from "../src/dev/findings/started-work.ts";
import { DisposableEffect, ViewModel, flushSync, key, mutableStateOf, rememberViewModel, retain } from "../src/framework.ts";
import type { AppRouter } from "../src/router/router.ts";
import { renderWithRouter, type TestScreen } from "../src/testing/index.ts";
import { PATIENCE, answerLikeDevServer } from "./dev-server-answers.ts";

/** Node can be asked to collect. A browser cannot, which is why the tools wait for it. */
const node = (globalThis as unknown as { process: { getBuiltinModule(name: string): any } }).process;
node.getBuiltinModule("node:v8").setFlagsFromString("--expose-gc");
const collect = node.getBuiltinModule("node:vm").runInNewContext("gc") as () => void;
const nextTask = () => new Promise((done) => setTimeout(done, 2));

const kept: unknown[] = [];
class SongViewModel extends ViewModel {}
let screen: TestScreen | null = null;
afterEach(() => {
  screen?.dispose();
  screen = null;
  kept.length = 0;
  vi.restoreAllMocks();
});

describe("ViewModels that stay in memory", () => {
  const isShown = mutableStateOf(true);
  const rows = (Row: (props: { id: number }) => void) => () => {
    if (isShown.value) for (const id of [1, 2, 3]) key(id, () => Row({ id }));
  };
  const leave = () => {
    isShown.value = false;
    flushSync();
  };
  beforeEach(() => { isShown.value = true; });
  /** Several rounds, as they come by themselves in a browser. */
  const after = async (objects: ReturnType<typeof watchKeptObjects>) => {
    let found = objects.check();
    for (let i = 0; i < 6; i++) {
      await nextTask();
      collect();
      await nextTask();
      found = objects.check();
    }
    return found.map(({ name, count, of }) => ({ name, count, of }));
  };

  it("are told when something outside of the page has them", async () => {
    const objects = watchKeptObjects();
    const Row = ({ id }: { id: number }) => { const vm = rememberViewModel(() => new SongViewModel()); if (id < 3) kept.push(vm); };
    screen = renderWithRouter(rows(Row));
    objects.look();
    expect(await after(objects)).toEqual([]);
    leave();
    expect(await after(objects)).toEqual([{ name: "SongViewModel", count: 2, of: 3 }]);
  });

  it("are left alone while their page is kept for the back button", async () => {
    const objects = watchKeptObjects();
    const Row = (_: { id: number }) => {
      const vm = rememberViewModel(() => new SongViewModel());
      retain(() => ({ vm }));
    };
    screen = renderWithRouter(rows(Row));
    objects.look();
    const { retained } = (screen.router as AppRouter).entries;
    const page = visitNow();
    retained.switchPage({ id: page, position: 0 }, "next", leave);
    expect(await after(objects)).toEqual([]);
    // Nobody can go back anymore, and then they are gone as well.
    retained.releaseEntry(page);
    expect(await after(objects)).toEqual([]);
  });
});

describe("the search for what stays", () => {
  let work: StartedWorkWatch;
  let memory: MemoryWatch;
  const timers: ReturnType<typeof setInterval>[] = [];
  afterEach(() => {
    memory.stop();
    work.stop();
    appPlaces.forget();
    for (const timer of timers.splice(0)) clearInterval(timer);
  });

  it("puts it among the findings, and takes it back once it has ended", async () => {
    answerLikeDevServer();
    const store = createFindingStore();
    work = watchStartedWork();
    memory = watchMemory(store, work);
    const Clock = () => DisposableEffect("on", () => { timers.push(setInterval(() => {}, 1000)); });
    for (let i = 0; i < 3; i++) renderWithRouter(() => Clock()).dispose();
    await vi.waitFor(async () => {
      await memory.check();
      expect(store.all).toHaveLength(1);
    }, PATIENCE);
    expect(store.all[0]).toMatchObject({ kind: "memory", price: "3 left", place: { line: 7 }, words: "3 intervals (1000 ms) of Clock go on, although what started them is gone." });
    for (const timer of timers.splice(0)) clearInterval(timer);
    await memory.check();
    expect(store.all).toEqual([]);
  });
});
