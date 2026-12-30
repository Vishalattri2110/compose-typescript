import { afterEach, expect, it, vi } from "vitest";
import { defineComposableElement, renderIsolated, Slot } from "../src/embed/index.ts";
import { BasicButton, BasicText } from "../src/framework.ts";
import { earlyEvents } from "../src/host/early-events.ts";

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

/** A part inside another site is always made in the browser, so there is nothing that somebody could have done before. */
it("leaves the page of somebody else alone", () => {
  vi.spyOn(CSSStyleSheet.prototype, "insertRule").mockImplementation(() => 0);
  document.body.innerHTML = '<form><input name="theirs"><early-part><input name="inside" value="old"></early-part><div></div></form>';
  const [theirs, inside] = document.querySelectorAll("input");
  theirs.value = "typed";
  inside.value = "typed too";
  const heard = vi.fn();
  for (const type of ["input", "change", "focusin", "click", "submit"]) document.addEventListener(type, heard);
  const listen = vi.spyOn(window, "addEventListener");
  const pressed = vi.fn();
  defineComposableElement("early-part", {}, () => {
    BasicButton({ onClick: pressed }, () => BasicText("Press"));
    Slot();
  });
  const part = renderIsolated(document.querySelector("div")!, () => BasicText("Second"));

  expect(document.querySelector("early-part")!.shadowRoot!.textContent).toContain("Press");
  expect([theirs.value, inside.value]).toEqual(["typed", "typed too"]);
  expect(heard).not.toHaveBeenCalled();
  expect(pressed).not.toHaveBeenCalled();
  expect(listen.mock.calls.map(([type]) => type).filter((type) => /^(click|keydown|input|submit|composition|pagehide|pageshow)/.test(type))).toEqual([]);
  expect([window, earlyEvents()]).toEqual([expect.not.objectContaining({ composeTypescriptEarly: expect.anything() }), []]);
  part.dispose();
  for (const type of ["input", "change", "focusin", "click", "submit"]) document.removeEventListener(type, heard);
});
