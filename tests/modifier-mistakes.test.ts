import { afterEach, describe, expect, it, vi } from "vitest";
import { Element, Modifier, renderComposable, renderToString } from "../src/framework.ts";

afterEach(() => { vi.unstubAllEnvs(); document.body.replaceChildren(); });

describe("a condition of a modifier", () => {
  it("wants the chain that it gives", () => {
    expect(() => Modifier.padding(8).hover(() => Modifier.background("red"))).toThrow("hover((m) => m.background(...))");
    expect(() => Modifier.md(() => Modifier.padding(4))).toThrow("Go on from the modifier that you get");
    expect(() => Modifier.hover((m) => m).md((m) => m.then(Modifier.padding(4)))).not.toThrow();
  });
  it("only says so while developing", () => {
    vi.stubEnv("DEV", false);
    expect(() => Modifier.hover(() => Modifier.background("red"))).not.toThrow();
  });
});

it("aria attributes that are on have a word, on the server and in the browser", () => {
  const Row = () => Element("div", { modifier: Modifier.attr("aria-expanded", true), attrs: { "aria-busy": true, hidden: true, "aria-live": false } });
  expect(renderToString(Row).html).toBe('<div aria-expanded="true" aria-busy="true" hidden></div>');
  const root = document.body.appendChild(document.createElement("div"));
  const app = renderComposable(root, Row);
  expect([root.firstElementChild!.getAttribute("aria-expanded"), root.firstElementChild!.getAttribute("hidden")]).toEqual(["true", ""]);
  app.dispose();
});
