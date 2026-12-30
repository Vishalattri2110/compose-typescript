import { afterEach, beforeEach, describe, expect, expectTypeOf, it, vi } from "vitest";
import { flushSync, renderComposable, type MutableState } from "../src/framework.ts";
import type { StandardSchema } from "../src/forms/index.ts";
import { noteTakenOver } from "../src/saveable/page-takeover.ts";
import { clearStoredState, storedStateOf } from "../src/storage/index.ts";
import { Text } from "../src/ui/index.ts";

const KEY = "stored:/:";
const written = (name: string, storage: Storage = localStorage) => JSON.parse(storage.getItem(KEY + name) ?? "null");
const put = (name: string, value: unknown, more: object = {}, storage: Storage = localStorage) =>
  storage.setItem(KEY + name, JSON.stringify({ value, version: 1, at: Date.now(), ...more }));
/** What another tab causes. Its own writes tell nobody in the same tab. */
const fromOtherTab = (name: string | null, storage: Storage = localStorage) =>
  dispatchEvent(Object.assign(new Event("storage"), { key: name === null ? null : KEY + name, storageArea: storage }));
/** Every test has a name of its own, because the same name gives the same state for as long as the page is open. */
let count = 0;
const fresh = () => `value-${count++}`;

beforeEach(() => { vi.useFakeTimers(); localStorage.clear(); sessionStorage.clear(); });
afterEach(() => { clearStoredState(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe("storedStateOf", () => {
  it("starts with the default, and writes a change after a moment", () => {
    const name = fresh();
    const size = storedStateOf(name, "m");
    expectTypeOf(size).toExtend<MutableState<string>>();
    expect([size.value, size.isRestored]).toEqual(["m", true]);
    size.value = "l";
    size.value = "xl";
    expect(written(name)).toBeNull();
    vi.advanceTimersByTime(100);
    expect(written(name)).toMatchObject({ value: "xl", version: 1 });
  });

  it("has the value of an earlier visit from the start", () => {
    const name = fresh();
    put(name, { size: "l" });
    expect(storedStateOf(name, { size: "m" }).value).toEqual({ size: "l" });
  });

  it("runs composables again that read it", () => {
    const size = storedStateOf(fresh(), "m");
    const container = document.createElement("div");
    const app = renderComposable(container, () => Text(size.value));
    size.value = "l";
    flushSync();
    expect(container.textContent).toBe("l");
    app.dispose();
  });

  it("is the same state for the same name, and says so when the defaults differ", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const name = fresh();
    const first = storedStateOf(name, 1);
    expect(storedStateOf(name, 1)).toBe(first);
    expect(error).not.toHaveBeenCalled();
    expect(storedStateOf(name, 2)).toBe(first);
    expect(error.mock.calls[0][0]).toContain("twice with different defaults");
  });

  it("writes at once when the page goes away", () => {
    const name = fresh();
    storedStateOf(name, 0).value = 1;
    dispatchEvent(new Event("pagehide"));
    expect(written(name).value).toBe(1);
  });

  it("keeps a value for the tab only", () => {
    const name = fresh();
    const step = storedStateOf(name, 0, { in: "session" });
    step.value = 2;
    vi.advanceTimersByTime(100);
    expect(written(name)).toBeNull();
    expect(written(name, sessionStorage).value).toBe(2);
    expect(storedStateOf(name, 0).value).toBe(0);
  });

  it("goes back to the default with clear(), also when a change was about to be written", () => {
    const name = fresh();
    const size = storedStateOf(name, "m");
    size.value = "l";
    size.clear();
    vi.advanceTimersByTime(1000);
    expect([size.value, written(name)]).toEqual(["m", null]);
  });

  it("forgets everything of this site for signing out, and nothing else", () => {
    const [name, other] = [fresh(), fresh()];
    put(other, "from a page that is not open");
    localStorage.setItem("of somebody else", "1");
    const size = storedStateOf(name, "m");
    size.value = "l";
    vi.advanceTimersByTime(100);
    clearStoredState();
    expect([size.value, written(name), written(other), localStorage.getItem("of somebody else")]).toEqual(["m", null, null, "1"]);
  });

  it("goes on in memory when the browser refuses", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("localStorage", new Proxy({}, { get: () => { throw new DOMException("The operation is insecure.", "SecurityError"); } }));
    try {
      const size = storedStateOf(fresh(), "m");
      size.value = "l";
      vi.advanceTimersByTime(100);
      expect(size.value).toBe("l");
      expect(console.warn).toHaveBeenCalledOnce();
      expect(() => size.clear()).not.toThrow();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("does not write what JSON would change, and says what it is", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const name = fresh();
    storedStateOf<{ at: unknown }>(name, { at: null }).value = { at: new Date() };
    vi.advanceTimersByTime(100);
    expect(written(name)).toBeNull();
    expect(error.mock.calls[0][0]).toContain('"at" is Date');
  });
});

describe("what was stored is not trusted", () => {
  it.each([
    ["broken text", "{"], ["something else", '"l"'], ["null", "null"], ["no version", '{"value":"l"}'], ["another kind", '{"value":7,"version":1,"at":1}'],
  ])("%s gives the default", (_what, text) => {
    const name = fresh();
    localStorage.setItem(KEY + name, text);
    expect(storedStateOf(name, "m").value).toBe("m");
  });

  it("fills in what is new in an object, and what has become another kind", () => {
    const name = fresh();
    put(name, { size: 3, serif: true, gone: "stays" });
    expect(storedStateOf<object>(name, { size: "m", serif: false, width: 60 }).value).toEqual({ size: "m", serif: true, width: 60, gone: "stays" });
  });

  it("does not take a list for an object", () => {
    const name = fresh();
    put(name, ["a"]);
    expect(storedStateOf(name, { a: 1 }).value).toEqual({ a: 1 });
  });

  const small: StandardSchema<any, number> = {
    "~standard": { version: 1, vendor: "test", validate: (value) => (typeof value === "number" && value < 10 ? { value } : { issues: [{ message: "Too large" }] }) },
  };
  it("asks a schema", () => {
    const [right, wrong] = [fresh(), fresh()];
    put(right, 5);
    put(wrong, 50);
    expect([storedStateOf(right, 1, { schema: small }).value, storedStateOf(wrong, 1, { schema: small }).value]).toEqual([5, 1]);
  });
  it("asks a function", () => {
    const [right, wrong] = [fresh(), fresh()];
    put(right, ["a", 1, "b"]);
    put(wrong, "a");
    const texts = (value: unknown) => (Array.isArray(value) ? value.filter((v) => typeof v === "string") : undefined);
    expect([right, wrong].map((name) => storedStateOf(name, ["default"], { schema: texts }).value)).toEqual([["a", "b"], ["default"]]);
  });
  it("needs a schema that answers at once", () => {
    const name = fresh();
    put(name, 5);
    const slow: StandardSchema<any, number> = { "~standard": { version: 1, vendor: "test", validate: async (value) => ({ value: value as number }) } };
    expect(() => storedStateOf(name, 1, { schema: slow })).toThrow("answers at once");
  });

  it("converts old values, and drops them without a way to", () => {
    const [with_, without] = [fresh(), fresh()];
    put(with_, "large");
    put(without, "large");
    const options = { version: 2, migrate: (old: string, from: number) => (from === 1 ? { size: old } : undefined) };
    expect(storedStateOf(with_, { size: "medium" }, options).value).toEqual({ size: "large" });
    expect(storedStateOf(without, { size: "medium" }, { version: 2 }).value).toEqual({ size: "medium" });
  });
  it("does not read what a newer version of the app has written", () => {
    const name = fresh();
    put(name, "l", { version: 3 });
    expect(storedStateOf(name, "m", { version: 2, migrate: () => "wrong" }).value).toBe("m");
  });

  it("forgets what has not been changed for long", () => {
    const [old, recent] = [fresh(), fresh()];
    put(old, "l", { at: Date.now() - 2000 });
    put(recent, "l", { at: Date.now() - 500 });
    expect([old, recent].map((name) => storedStateOf(name, "m", { expiresAfterMillis: 1000 }).value)).toEqual(["m", "l"]);
  });
});

describe("what an app has kept by itself before", () => {
  it("is taken over once, and checked", () => {
    const name = fresh();
    localStorage.setItem("own-settings", '{"size":"l","old":1,"dark":"yes"}');
    const settings = storedStateOf(name, { size: "m", dark: false }, { oldKey: "own-settings" });
    expect(settings.value).toEqual({ size: "l", old: 1, dark: false });
    expect([localStorage.getItem("own-settings"), written(name).value.size]).toEqual([null, "l"]);
  });

  it("does not replace what is newer, and may be damaged", () => {
    const [name, other] = [fresh(), fresh()];
    put(name, "new");
    localStorage.setItem("own", '"old"');
    expect(storedStateOf(name, "", { oldKey: "own" }).value).toBe("new");
    localStorage.setItem("broken", "{");
    expect(storedStateOf(other, "default", { oldKey: "broken" }).value).toBe("default");
  });
});

describe("other tabs", () => {
  it("are followed", () => {
    const name = fresh();
    const size = storedStateOf(name, "m");
    put(name, "l");
    fromOtherTab(name);
    expect(size.value).toBe("l");
    localStorage.removeItem(KEY + name);
    fromOtherTab(name);
    expect(size.value).toBe("m");
  });

  it("do not take away what was changed here a moment ago", () => {
    const name = fresh();
    const size = storedStateOf(name, "m");
    size.value = "s";
    put(name, "l");
    fromOtherTab(name);
    vi.advanceTimersByTime(100);
    expect([size.value, written(name).value]).toEqual(["s", "s"]);
  });

  it("clear everything", () => {
    const size = storedStateOf(fresh(), "m");
    const step = storedStateOf(fresh(), 0, { in: "session" });
    [size.value, step.value] = ["l", 2];
    fromOtherTab(null);
    expect([size.value, step.value]).toEqual(["m", 2]);
  });

  it("are caught up with when the browser brings back a page", () => {
    const name = fresh();
    const size = storedStateOf(name, "m");
    put(name, "l");
    dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
    expect(size.value).toBe("l");
  });
});

/** Last, because a page is only taken over once. */
describe("a page with finished HTML", () => {
  it("shows the default until it is taken over", () => {
    document.body.innerHTML = '<div id="app"><p>m</p></div><script id="compose-typescript-data" type="application/json">{}</script>';
    const names = [fresh(), fresh(), fresh(), fresh()];
    for (const name of names) put(name, 5);
    const [left, chosen, counted, cleared] = names.map((name) => storedStateOf(name, 0));
    const seen: boolean[] = [];
    const app = renderComposable(document.createElement("div"), () => { seen.push(left.isRestored); });
    chosen.value = 1;
    counted.update((n) => n + 1);
    cleared.clear();
    expect([left.value, chosen.value, counted.value, cleared.value]).toEqual([0, 1, 0, 0]);
    noteTakenOver();
    flushSync();
    expect([left.value, chosen.value, counted.value, cleared.value]).toEqual([5, 1, 6, 0]);
    expect(seen).toEqual([false, true]);
    vi.advanceTimersByTime(100);
    expect(names.map((name) => written(name)?.value)).toEqual([5, 1, 6, undefined]);
    app.dispose();
    document.body.innerHTML = "";
  });
});
