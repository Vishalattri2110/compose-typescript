import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { findLeftWork, leftWords } from "../src/dev/findings/left-work.ts";
import { watchStartedWork, type StartedWork, type StartedWorkWatch } from "../src/dev/findings/started-work.ts";
import { DisposableEffect, Element, LaunchedEffect, flushSync, mutableStateOf, renderComposable, type Composition } from "../src/framework.ts";
import { PATIENCE } from "./dev-server-answers.ts";

let watch: StartedWorkWatch;
let app: Composition | null = null;
const timers: ReturnType<typeof setInterval>[] = [];
beforeEach(() => { watch = watchStartedWork(); });
afterEach(() => {
  app?.dispose();
  app = null;
  for (const timer of timers.splice(0)) clearInterval(timer);
  watch.stop();
  vi.restoreAllMocks();
});
const show = (content: () => void) => {
  app?.dispose();
  app = renderComposable(document.body.appendChild(document.createElement("div")), content);
};
/** Browsers say on the window which event is being handled. happy-dom does not. */
const handling = (event: Event, work: () => void) => {
  Object.defineProperty(globalThis, "event", { configurable: true, value: event });
  work();
  Reflect.deleteProperty(globalThis, "event");
};
const kinds = () => [...watch.all].map(({ kind }) => kind);
const left = () => findLeftWork(watch, new WeakMap<StartedWork, number>(), 0, 0).left.map(leftWords);

describe("work that was started", () => {
  it("is known with its owner until it ends", () => {
    const Clock = () => DisposableEffect("on", () => {
      const timer = setInterval(() => {}, 1000);
      const resized = () => {};
      addEventListener("resize", resized);
      document.body.appendChild(document.createElement("p")).addEventListener("click", resized);
      return () => {
        clearInterval(timer);
        removeEventListener("resize", resized);
      };
    });
    show(() => Clock());
    // The one on an element goes with the element.
    expect(kinds()).toEqual(["interval", "listener"]);
    expect([...watch.all].map(({ ownerName, detail }) => [ownerName, detail])).toEqual([["Clock", "1000 ms"], ["Clock", '"resize" of window']]);
    app!.dispose();
    expect(kinds()).toEqual([]);
  });

  it("ends with its signal, or after the only time that it was wanted", () => {
    const controller = new AbortController();
    addEventListener("resize", () => {}, { signal: controller.signal });
    addEventListener("scroll", () => {}, { once: true });
    addEventListener("scroll", () => {}, { signal: AbortSignal.abort() });
    expect(kinds()).toEqual(["listener", "listener"]);
    controller.abort();
    dispatchEvent(new Event("scroll"));
    expect(kinds()).toEqual([]);
  });

  it("carries along which click it came from, also through timers and requests", async () => {
    const seen: (string | null)[] = [];
    const note = () => { const { event } = watch.origin(); seen.push(event && `${event.type} on ${event.target}`); };
    watch.stop();
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("{}"));
    watch = watchStartedWork();
    show(() => Element("button", {
      on: { click: (event) => handling(event, async () => {
        note();
        await new Promise((done) => setTimeout(done, 1));
        note();
        await fetch("/x.json");
        note();
      }) }, text: "Save",
    }));
    document.querySelector("button")!.click();
    await vi.waitFor(() => expect(seen).toHaveLength(3), PATIENCE);
    expect(seen).toEqual(["click on “Save”", "click on “Save”", "click on “Save”"]);
    await vi.waitFor(() => expect(watch.origin().event).toBeNull(), PATIENCE);
  });

  it("does not say what somebody typed", () => {
    let target = "";
    show(() => Element("input", { attrs: { name: "password" }, on: { input: (event) => handling(event, () => { target = watch.origin().event!.target; }) } }));
    const field = document.querySelector("input")!;
    field.value = "secret";
    field.dispatchEvent(new Event("input"));
    expect(target).toBe("“password”");
  });

  it("puts back the functions of the browser", () => {
    watch.stop();
    const now = () => [setInterval, clearTimeout, requestAnimationFrame, fetch, EventTarget.prototype.addEventListener];
    const before = now();
    watch = watchStartedWork();
    now().forEach((each, i) => expect(each).not.toBe(before[i]));
    watch.stop();
    now().forEach((each, i) => expect(each).toBe(before[i]));
  });
});

describe("work that is left behind", () => {
  const Page = () => DisposableEffect("on", () => { timers.push(setInterval(() => {}, 1000)); });

  it("is told once it happens twice, because something for the whole app is only started once", () => {
    show(() => Page());
    expect(left()).toEqual([]);
    show(() => {});
    expect(left()).toEqual([]);
    show(() => Page());
    show(() => {});
    expect(left()).toEqual(["2 intervals (1000 ms) of Page go on, although what started them is gone."]);
  });

  it("is also what an effect leaves when its key changes", () => {
    const turn = mutableStateOf(0);
    const Clock = () => DisposableEffect(turn.value, () => { timers.push(setInterval(() => {}, 1000)); });
    show(() => Clock());
    for (let i = 0; i < 2; i++) {
      turn.value++;
      flushSync();
    }
    expect(left()).toEqual(["2 intervals (1000 ms) of Clock go on, although what started them is gone."]);
  });

  it("is a loop that does not notice that it is over, and not one that ends", async () => {
    const pause = () => new Promise((done) => setTimeout(done, 1));
    let isOver = false;
    const Loop = () => LaunchedEffect("on", async () => { while (!isOver) await pause(); });
    const Good = () => LaunchedEffect("on", async ({ signal }) => { while (!signal.aborted) await pause(); });
    for (let i = 0; i < 2; i++) show(() => { Loop(); Good(); });
    show(() => {});
    await vi.waitFor(() => expect(left()).toEqual(["2 timers that start themselves again of Loop go on, although what started them is gone."]), PATIENCE);
    isOver = true;
    await vi.waitFor(() => expect(kinds()).toEqual([]), PATIENCE);
  });
});
