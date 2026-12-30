import { afterEach, describe, expect, it, vi } from "vitest";
import { hasEarly, loadEarly } from "../src/app/find-early.ts";
import { EARLY_EVENTS_SCRIPT, forgetEarlyEvents } from "../src/host/early-events.ts";

let arrives: () => Promise<unknown>;
vi.mock("../src/app/early.ts", () => arrives());

const page = (html: string) => {
  const box = document.body.appendChild(document.createElement("div"));
  box.innerHTML = html;
  // The simulated page does not know which option is chosen.
  for (const option of box.querySelectorAll("option")) Object.defineProperty(option, "selected", { writable: true, value: option.defaultSelected });
  return box;
};
afterEach(() => {
  forgetEarlyEvents();
  document.body.innerHTML = "";
  vi.useRealTimers();
  vi.resetModules();
});

describe("whether somebody was faster than the code of the page", () => {
  const FIELDS = '<input value="a"><input type="checkbox" checked><input type="checkbox"><input type="radio" checked><input type="hidden" value="x"><textarea>b</textarea><select><option value="1">1</option><option value="2" selected>2</option></select><input type="file"><p contenteditable="true">c</p>';

  it("is no for a page that nobody touched", () => {
    const box = page(FIELDS);
    new Function(EARLY_EVENTS_SCRIPT)();
    expect(hasEarly(box)).toBe(false);
    expect(hasEarly(page("<p>text</p>"))).toBe(false);
  });

  it.each<[string, (box: HTMLElement) => void]>([
    ["a text", (box) => { box.querySelector("input")!.value = "ab"; }],
    ["a text that is empty now", (box) => { box.querySelector("input")!.value = ""; }],
    ["a longer text", (box) => { box.querySelector("textarea")!.value = "bc"; }],
    ["a box that was off", (box) => { box.querySelectorAll<HTMLInputElement>("[type=checkbox]")[1].checked = true; }],
    ["a box that was on", (box) => { box.querySelector<HTMLInputElement>("[type=checkbox]")!.checked = false; }],
    ["a choice", (box) => { box.querySelectorAll("option").forEach((option, i) => { option.selected = i === 0; }); }],
  ])("is yes for %s, also without the script of the page", (_, change) => {
    const box = page(FIELDS);
    change(box);
    expect(hasEarly(box)).toBe(true);
  });

  it("is yes for anything that was pressed or typed", () => {
    const box = page(FIELDS);
    new Function(EARLY_EVENTS_SCRIPT)();
    box.querySelector("p")!.dispatchEvent(new Event("input", { bubbles: true }));
    expect(hasEarly(box)).toBe(true);
  });
});

describe("the code for them", () => {
  it("does not hold up the page when it cannot be loaded", async () => {
    arrives = () => Promise.reject(new Error("offline"));
    expect(await loadEarly(page(""))).toBeNull();
  });

  it("holds it up for three seconds at most when the line stands still", async () => {
    vi.useFakeTimers();
    arrives = () => new Promise(() => {});
    const done = vi.fn();
    void loadEarly(page("")).then(done);
    await vi.advanceTimersByTimeAsync(2900);
    expect(done).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    expect(done).toHaveBeenCalledWith(null);
  });
});
