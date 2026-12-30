import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDevButton, type DevButton } from "../src/dev/button/dev-button.ts";
import { openMenu, type Menu } from "../src/dev/button/menu.ts";
import { createFindingStore, type FindingStore } from "../src/dev/findings/finding-store.ts";
import { readSaved } from "../src/dev/panel/saved.ts";
import { mutableStateOf, renderComposable, type Composition } from "../src/framework.ts";
import { Text } from "../src/ui/index.ts";

let findings: FindingStore;
let shadow: ShadowRoot;
let made: DevButton[] = [];
let menu: Menu | null = null;
let app: Composition | null = null;
const calls: string[] = [];
const place = { file: "/app/src/page.ts", line: 7, column: 3, name: "src/page.ts:7:3" };
const create = (start = "1"): DevButton => {
  const button = createDevButton({ findings, start, onPress: ({ isKeyboard }) => calls.push(isKeyboard ? "key" : "pointer") });
  made.push(button);
  return button;
};
const button = () => shadow.querySelector<HTMLButtonElement>(".button")!;
const label = () => button().getAttribute("aria-label");

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  calls.length = 0;
  findings = createFindingStore();
  vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}"));
  const attach = Element.prototype.attachShadow;
  vi.spyOn(Element.prototype, "attachShadow").mockImplementation(function (this: Element, options) {
    expect(options.mode).toBe("closed");
    return (shadow = attach.call(this, options));
  });
});
afterEach(() => {
  menu?.close();
  menu = null;
  for (const { host } of made) host.remove();
  made = [];
  app?.dispose();
  app = null;
  vi.restoreAllMocks();
});

describe("the button of the dev server", () => {
  it("says in words what its number, its color, and its ring show", () => {
    const { setWorking } = create();
    const seen = () => [label(), shadow.querySelector(".count:not([hidden])")?.textContent ?? null, shadow.querySelector(".dot:not([hidden])") !== null];
    expect(seen()).toEqual(["Developer tools", null, false]);
    findings.put({ id: "w", kind: "waste", cost: 1, words: "", place });
    expect(seen()).toEqual(["Developer tools, 1 finding", null, true]);
    for (const id of ["a", "b"]) findings.put({ id, kind: "error", cost: 0, words: "", place });
    expect(seen()).toEqual(["Developer tools, 2 errors, 1 other finding", "2", false]);
    setWorking(true);
    expect([label(), shadow.querySelector<HTMLElement>(".working")!.hidden]).toEqual(["Developer tools, 2 errors, 1 other finding, working", false]);
    findings.clear();
    setWorking(false);
    expect(seen()).toEqual(["Developer tools", null, false]);
  });

  it("goes to the corner it was dragged to, stays there, and does not take that for a press", () => {
    const { host } = create();
    expect(host.dataset.corner).toBe("bottom-left");
    const pointer = (type: string, x: number, y: number) => button().dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, button: 0, bubbles: true }));
    const drag = (x: number, y: number) => {
      pointer("pointerdown", 20, innerHeight - 20);
      pointer("pointermove", x, y);
      pointer("pointerup", x, y);
      button().dispatchEvent(new MouseEvent("click", { detail: 1, bubbles: true }));
    };
    drag(innerWidth - 50, 60);
    expect([host.dataset.corner, readSaved().corner, calls]).toEqual(["top-right", "top-right", []]);
    drag(21, innerHeight - 21); // a finger is never quite still
    expect([host.dataset.corner, calls]).toEqual(["top-right", ["pointer"]]);
    button().dispatchEvent(new MouseEvent("click", { detail: 0, bubbles: true }));
    expect(calls).toEqual(["pointer", "key"]);
    expect(create().host.dataset.corner).toBe("top-right");
  });

  it("stays away until the next start, except for errors", () => {
    const first = create("1");
    first.hide();
    expect([first.host.hidden, create("1").host.hidden, create("2").host.hidden]).toEqual([true, true, false]);
    findings.put({ id: "w", kind: "waste", cost: 1, words: "", place });
    expect(first.host.hidden).toBe(true);
    findings.put({ id: "e", kind: "error", cost: 1, words: "", place });
    expect(first.host.hidden).toBe(false);
    findings.remove("e");
    expect(first.host.hidden).toBe(true);
  });

  it("keeps its clicks and keys from the page", () => {
    create();
    const heard: string[] = [];
    const listen = (event: Event) => heard.push(event.type);
    for (const type of ["click", "pointerdown", "keydown"]) document.addEventListener(type, listen);
    for (const type of ["click", "pointerdown", "keydown"]) button().dispatchEvent(new Event(type, { bubbles: true, composed: true }));
    for (const type of ["click", "pointerdown", "keydown"]) document.removeEventListener(type, listen);
    expect(heard).toEqual([]);
  });
});

describe("its menu", () => {
  const open = (takeFocus = false) => {
    const { host } = create();
    const log: string[] = [];
    const note = (text: string) => () => void log.push(text);
    menu = openMenu({
      findings, root: shadow.querySelector<HTMLElement>(".root")!, isPanelOpen: () => false, onPanel: note("panel"), onMore: note("more"), onMove: note("move"), onHide: note("hide"),
      onClose: ({ isKeyboard }) => log.push(isKeyboard ? "closed by key" : "closed"),
    }, { takeFocus });
    return { host, log, dialog: () => shadow.querySelector<HTMLElement>("[role=dialog]"), press: (text: string) => [...shadow.querySelectorAll("button")].find((each) => each.textContent!.includes(text))!.click() };
  };

  it("lists findings, and each leads to its place", () => {
    const { dialog, log, press } = open();
    expect(dialog()!.textContent).toContain("Nothing so far.");
    findings.put({ id: "w", kind: "waste", cost: 1, words: "Card ran 12 times for nothing.", advice: "Keep it.", place });
    findings.put({ id: "e", kind: "error", cost: 0, words: "No place", place: null });
    expect(shadow.querySelector("h2")!.textContent).toBe("2 findings");
    const line = shadow.querySelector<HTMLButtonElement>("button.finding")!;
    expect([line.getAttribute("aria-label"), line.title]).toEqual(["Waste: Card ran 12 times for nothing. Open src/page.ts:7 in the editor", "Card ran 12 times for nothing.\nKeep it."]);
    line.click();
    expect(fetch).toHaveBeenLastCalledWith("/__open-in-editor?file=%2Fapp%2Fsrc%2Fpage.ts%3A7%3A3");
    for (let i = 0; i < 8; i++) findings.put({ id: String(i), kind: "waste", cost: 0, words: "x", place });
    expect(shadow.querySelectorAll(".finding")).toHaveLength(6);
    press("4 more in the panel");
    expect([log, dialog()]).toEqual([["closed", "more"], null]);
  });

  it("counts what is on the page", () => {
    const Page = () => Text(String(mutableStateOf(1).value));
    app = renderComposable(document.createElement("div"), () => Page());
    const { dialog } = open();
    expect(dialog()!.textContent).toMatch(/Runs\d+, and 0 skipped\d+ composables on the page now/);
    expect(dialog()!.textContent).not.toContain("Route"); // there is no router
  });

  it("closes with Escape before the page hears of it, and with a press elsewhere", () => {
    const first = open(true);
    expect(shadow.activeElement).toBe(first.dialog());
    const heard = vi.fn();
    addEventListener("keydown", heard);
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    removeEventListener("keydown", heard);
    expect([first.log, first.dialog(), heard.mock.calls.length]).toEqual([["closed by key"], null, 0]);
    const second = open();
    second.dialog()!.dispatchEvent(new Event("pointerdown", { bubbles: true, composed: true }));
    expect(second.dialog()).not.toBeNull();
    document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    expect([second.log, second.dialog()]).toEqual([["closed"], null]);
  });
});
