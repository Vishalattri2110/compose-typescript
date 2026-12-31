import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BasicButton, BasicStepper, BasicText, Element, Modifier, flushSync, key, mutableStateOf, renderComposable, renderToString, type Composition, type Content } from "../src/framework.ts";
import { Button, SearchBar } from "../src/ui/index.ts";
import { Button as MaterialButton } from "../src/material/index.ts";

let app: Composition | undefined;
beforeEach(() => { document.body.innerHTML = ""; });
afterEach(() => { app?.dispose(); app = undefined; });
const show = (content: Content) => {
  const box = document.createElement("div");
  document.body.append(box);
  app = renderComposable(box, content);
};
const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const later = () => new Promise((done) => setTimeout(done, 5));

describe("a button that is switched off by its own press", () => {
  const enabled = mutableStateOf(true);
  beforeEach(() => { enabled.value = true; });
  const kinds: [string, (onClick: () => void) => void][] = [
    ["BasicButton", (onClick) => BasicButton({ enabled: enabled.value, onClick }, () => BasicText("Send"))],
    ["Button of Compose UI", (onClick) => Button({ enabled: enabled.value, onClick }, () => Element("span", { text: "Send" }))],
    ["Button of Compose Material", (onClick) => MaterialButton({ enabled: enabled.value, onClick }, () => Element("span", { text: "Send" }))],
  ];

  for (const [name, draw] of kinds) {
    it(`keeps the focus until it goes on by itself: ${name}`, () => {
      let presses = 0;
      let around = 0;
      show(() => Element("div", { on: { click: () => { around++; } } }, () => {
        draw(() => { presses++; enabled.value = false; });
        Element("input");
      }));
      const button = $<HTMLButtonElement>("button");
      button.focus();
      button.click();
      flushSync();
      expect([presses, around]).toEqual([1, 1]);
      expect(button.disabled).toBe(false);
      expect(button.getAttribute("aria-disabled")).toBe("true");

      button.click();
      expect([presses, around]).toEqual([1, 1]);

      $("input").focus();
      expect(button.disabled).toBe(true);
      expect(button.hasAttribute("aria-disabled")).toBe(false);
    });
  }

  it("is an ordinary button again when it is switched on meanwhile", () => {
    let presses = 0;
    show(() => BasicButton({ enabled: enabled.value, onClick: () => { presses++; } }, () => BasicText("Send")));
    const button = $<HTMLButtonElement>("button");
    button.focus();
    enabled.value = false;
    flushSync();
    enabled.value = true;
    flushSync();
    expect(button.hasAttribute("aria-disabled")).toBe(false);
    button.click();
    button.blur();
    expect(button.disabled).toBe(false);
    expect(presses).toBe(1);
  });

  describe("that something else says to be off for a while", () => {
    const loading = mutableStateOf(false);
    beforeEach(() => { loading.value = false; });
    const sources: [string, () => void][] = [
      ["loading of BasicButton", () => BasicButton({ enabled: enabled.value, loading: loading.value, onClick: () => { presses++; } }, () => BasicText("Send"))],
      ["loading of Button in Compose UI", () => Button({ enabled: enabled.value, loading: loading.value, onClick: () => { presses++; } }, () => Element("span", { text: "Send" }))],
      ["loading of Button in Compose Material", () => MaterialButton({ enabled: enabled.value, loading: loading.value, onClick: () => { presses++; } }, () => Element("span", { text: "Send" }))],
      ["a modifier", () => BasicButton({
        enabled: enabled.value, onClick: () => { presses++; }, modifier: Modifier.attrs({ "aria-disabled": loading.value ? "true" : undefined }),
      }, () => BasicText("Send"))],
    ];
    let presses = 0;
    beforeEach(() => { presses = 0; });
    const now = (next: { enabled?: boolean; loading?: boolean }) => {
      enabled.value = next.enabled ?? enabled.value;
      loading.value = next.loading ?? loading.value;
      flushSync();
    };
    const said = () => { const { disabled } = $<HTMLButtonElement>("button"); return { disabled, says: $("button").getAttribute("aria-disabled") }; };
    const keptOff = { disabled: false, says: "true" };

    for (const [name, draw] of sources) {
      it(`goes on saying it after that has ended, until the focus moves on: ${name}`, () => {
        show(() => { draw(); Element("input"); });
        $("button").focus();
        now({ loading: true });
        now({ enabled: false });
        expect(said()).toEqual(keptOff);
        now({ loading: false });
        expect(said()).toEqual(keptOff);
        $("button").click();
        expect(presses).toBe(0);
        $("input").focus();
        expect(said()).toEqual({ disabled: true, says: null });
      });

      it(`also when that began afterwards: ${name}`, () => {
        show(() => { draw(); Element("input"); });
        $("button").focus();
        now({ enabled: false });
        now({ loading: true });
        expect(said()).toEqual(keptOff);
        now({ loading: false });
        expect(said()).toEqual(keptOff);
        now({ enabled: true });
        expect(said()).toEqual({ disabled: false, says: null });
      });

      it(`leaves what that says when the button is switched on: ${name}`, () => {
        show(draw);
        $("button").focus();
        now({ enabled: false });
        now({ enabled: true, loading: true });
        expect(said()).toEqual(keptOff);
        now({ loading: false });
        expect(said()).toEqual({ disabled: false, says: null });
      });

      it(`leaves it when the focus moves on: ${name}`, () => {
        show(() => { draw(); Element("input"); });
        $("button").focus();
        now({ enabled: false, loading: true });
        $("input").focus();
        expect(said()).toEqual({ disabled: true, says: "true" });
        now({ loading: false });
        expect(said()).toEqual({ disabled: true, says: null });
      });
    }
  });

  it("is disabled at once when the focus is elsewhere, and in exported HTML", () => {
    show(() => BasicButton({ enabled: enabled.value }, () => BasicText("Send")));
    enabled.value = false;
    flushSync();
    expect($<HTMLButtonElement>("button").disabled).toBe(true);
    expect(renderToString(() => BasicButton({ enabled: false }, () => BasicText("Send"))).html).toContain("disabled");
  });
});

describe("the content of a step", () => {
  const current = mutableStateOf(0);
  const steps = [{ label: "Plug" }, { label: "Cable" }];
  const Steps = () => BasicStepper({
    label: "Repair", steps, current: current.value, labels: { done: "done", error: "error", optional: "optional" },
    after: (step, { isCurrent }) => { if (isCurrent) key("content", () => BasicButton({ onClick: () => { current.value++; } }, () => BasicText(`Finish ${step.label}`))); },
  }, (step) => BasicText(step.label));
  beforeEach(() => { current.value = 0; });

  it("gives the focus to the next step when it goes away", async () => {
    show(Steps);
    $("button").focus();
    $("button").click();
    flushSync();
    await later();
    expect(document.activeElement!.getAttribute("aria-current")).toBe("step");
    expect(document.activeElement!.textContent).toBe("Cable");
  });

  it("does not take the focus from elsewhere", async () => {
    show(() => { Element("input"); Steps(); });
    $("button").focus();
    $("input").focus();
    current.value = 1;
    flushSync();
    await later();
    expect(document.activeElement!.tagName).toBe("INPUT");
  });
});

describe("a button in Safari, which gives it no focus when it is pressed", () => {
  /** As from a finger or the mouse, or with 0 as from a screen reader. */
  const pressIt = (button: HTMLElement, detail = 1) => {
    const e = new MouseEvent("click", { bubbles: true, cancelable: true, detail });
    Object.defineProperty(e, "isTrusted", { value: true });
    button.dispatchEvent(e);
    flushSync();
  };

  it("has it by the time that it opens something, which is where dialogs return to", () => {
    const seen: (Element | null)[] = [];
    show(() => Element("main", { attrs: { tabindex: -1 } }, () => BasicButton({ onClick: () => { seen.push(document.activeElement); } }, () => BasicText("Open"))));
    pressIt($("button"));
    // The browser moves it to whatever around the button can have it.
    $("main").focus();
    pressIt($("button"));
    expect(seen).toEqual([$("button"), $("button")]);
  });

  it("leaves it to a text field, which would lose the keyboard of a phone, and to what something else keeps it on", () => {
    show(() => {
      Element("input");
      Element("button", { text: "Other", attrs: { id: "other" } });
      BasicButton({ onClick: () => {} }, () => BasicText("Send"));
    });
    const send = [...document.querySelectorAll("button")].at(-1)!;
    $("input").focus();
    pressIt(send);
    expect(document.activeElement!.tagName).toBe("INPUT");
    $("#other").focus();
    pressIt(send);
    expect(document.activeElement!.id).toBe("other");
    // A screen reader presses without moving the focus first.
    pressIt(send, 0);
    expect(document.activeElement).toBe(send);
  });

  it("does not get it from click() in the code of an app", () => {
    show(() => BasicButton({ onClick: () => {} }, () => BasicText("Send")));
    $("button").click();
    expect(document.activeElement).toBe(document.body);
  });
});

it("SearchBar ends above the keyboard while it covers the screen of a phone", () => {
  const viewport = Object.assign(new EventTarget(), { height: window.innerHeight, offsetTop: 0, scale: 1 });
  vi.stubGlobal("visualViewport", viewport);
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
  show(() => SearchBar({ value: "s", onValueChange: () => {}, onSearch: () => {}, expanded: true, onExpandedChange: () => {}, label: "Search", closeLabel: "Close", clearLabel: "Clear" }, () => {}));
  viewport.height -= 300;
  viewport.dispatchEvent(new Event("resize"));
  expect($("search").style.getPropertyValue("--k-keyboard")).toBe("300px");
  vi.unstubAllGlobals();
});
