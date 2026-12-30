import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { BasicButton, BasicStepper, BasicText, Element, flushSync, key, mutableStateOf, renderComposable, renderToString, type Composition, type Content } from "../src/framework.ts";
import { Button } from "../src/ui/index.ts";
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
