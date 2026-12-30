import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Element, Modifier, defineTheme, extendModifier, flushSync, mutableStateOf, renderComposable, renderToString, type Composition, type Content } from "../src/framework.ts";
import { STYLE_ID, StyleRegistry, keptNames, setRegistry } from "../src/style/css-registry.ts";

let box: HTMLElement;
let app: Composition | undefined;
beforeEach(() => {
  document.body.innerHTML = "";
  box = document.createElement("div");
  document.body.append(box);
});
afterEach(() => {
  app?.dispose();
  app = undefined;
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
const show = (content: Content) => (app = renderComposable(box, content));
const withRegistry = <T>(registry: StyleRegistry, block: () => T): T => {
  const before = setRegistry(registry);
  try { return block(); } finally { setRegistry(before); }
};

/** Written down, because the pages and the styles that people have in their cache use them. */
const NAMES = { red: "kz0cn7k1xn7", hover: "ktlzcl3p2zw", hoverWhileEnabled: "k2bytqm3mc5h" };

describe("names of classes", () => {
  it("are the same as before they were kept", () => {
    const registry = new StyleRegistry();
    for (let i = 0; i < 2; i++) {
      expect(registry.classFor("base", "color", "red")).toBe(NAMES.red);
      expect(registry.classFor("hover", "color", "red")).toBe(NAMES.hover);
      expect(registry.classFor("hover", "color", "red", true)).toBe(NAMES.hoverWhileEnabled);
      expect(registry.classFor("base", "color", "red", true)).toBe(NAMES.red);
    }
  });

  it("bring their rule to every page, also when they are known from another one", () => {
    const chain = Modifier.color("teal").hover((m) => m.color("navy"));
    const pages = [1, 2].map(() => renderToString(() => Element("p", { modifier: chain, text: "a" })));
    expect(pages[1]).toEqual(pages[0]);
    expect(pages[1].css).toContain("{color:teal}");
    expect(pages[1].css).toContain("{color:navy}");
  });

  it("do not pile up while a value is another one all the time", () => {
    const registry = new StyleRegistry();
    for (let i = 0; i < 20_000; i++) registry.classFor("base", "width", `${i}px`);
    expect(keptNames()).toBeLessThanOrEqual(4000);
    const before = keptNames();
    registry.classFor("base", "background", `url("data:image/png;base64,${"A".repeat(5000)}")`);
    expect(keptNames()).toBe(before);
    expect(registry.classFor("base", "color", "red")).toBe(NAMES.red);
  });

  it("of a bad value have no rule on any page, however often it was seen", () => {
    vi.stubEnv("DEV", false);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const chain = Modifier.color("red;position:fixed");
    for (let page = 0; page < 3; page++) {
      const { css } = renderToString(() => { for (let i = 0; i < 3; i++) Element("p", { modifier: chain, text: "a" }); });
      expect(css).not.toContain("position:fixed");
    }
    expect(log).toHaveBeenCalledTimes(3);
  });

  it("of a bad property are refused on every page", () => {
    const chain = Modifier.css({ "color:red;x": "1" });
    for (let page = 0; page < 2; page++) expect(() => renderToString(() => Element("p", { modifier: chain }))).toThrow("Invalid name of a CSS property");
  });
});

describe("a chain that is used again", () => {
  it("adds its rules to another page", () => {
    const chain = Modifier.padding(3).attr("title", "x");
    const [one, other] = [new StyleRegistry(), new StyleRegistry()];
    const first = withRegistry(one, () => chain.toProps());
    expect(withRegistry(other, () => chain.toProps())).toEqual(first);
    expect(other.toCss()).toBe(one.toCss());
    expect(other.toCss()).toContain("padding-left:3px");
  });

  it("does not notice when somebody changes the list of classes", () => {
    const chain = Modifier.padding(3).color("red");
    const before = [...chain.toProps().classes];
    chain.toProps().classes.reverse().push("mine");
    expect(chain.toProps().classes).toEqual(before);
  });

  it("reads a style that follows something for every element", () => {
    const x = mutableStateOf(1);
    const chain = Modifier.graphicsLayer(() => ({ translationX: x.value }));
    show(() => Element("p", { modifier: chain }));
    const first = box.querySelector("p")!.style.cssText;
    x.value = 50;
    flushSync();
    app!.dispose();
    show(() => Element("p", { modifier: chain }));
    expect(box.querySelector("p")!.style.cssText).not.toBe(first);
    expect(box.querySelector("p")!.style.cssText).toContain("50px");
  });

  it("brings a theme along that was defined later", () => {
    const chain = Modifier.style({ color: "var(--late-colors-ink)" });
    const page = () => renderToString(() => Element("p", { modifier: chain, text: "a" })).css;
    expect(page()).not.toContain("--late-colors-ink:");
    const registry = new StyleRegistry();
    withRegistry(registry, () => {
      chain.toProps();
      defineTheme({ name: "late", colors: { ink: { light: "#123456", dark: "#abcdef" } } });
      chain.toProps();
    });
    expect(registry.toCss()).toContain("--late-colors-ink:");
  });
});

describe("chains without anything", () => {
  it("are the same chain", () => {
    const chain = Modifier.padding(1);
    expect(Modifier.css({})).toBe(Modifier);
    expect(Modifier.then(chain)).toBe(chain);
    expect(chain.then(Modifier)).toBe(chain);
    expect(Modifier.hover((m) => m.then(Modifier.color("red"))).toProps()).toEqual(Modifier.hover((m) => m.color("red")).toProps());
  });

  it("keep the methods of extendModifier()", () => {
    const Own = extendModifier({ card: (m, corner: number = 4) => m.borderRadius(corner) });
    expect(Own.then(Modifier.padding(1)).card(2).toProps().classes).toHaveLength(5);
  });

  it("still have to go on from the modifier of a condition", () => {
    expect(() => Modifier.hover(() => Modifier.then(Modifier.color("red")))).toThrow("Go on from the modifier that you get");
  });
});

it("a style that changes in every frame leaves nothing behind on the element or in the page", () => {
  const x = mutableStateOf(0);
  show(() => Element("p", { modifier: Modifier.padding(2).style({ left: `${x.value}px`, ...(x.value % 2 ? { top: "1px" } : {}) }) }));
  const p = box.querySelector("p")!;
  const names = keptNames();
  for (let i = 1; i <= 500; i++) {
    x.value = i;
    flushSync();
    expect(p.style.length).toBe(i % 2 ? 2 : 1);
  }
  expect(p.style.left).toBe("500px");
  expect(keptNames()).toBe(names);
});

describe("a page that came with its styles", () => {
  it("gets no rule twice, and only the new ones, also from another page in it", () => {
    const [chain, later] = [Modifier.padding(5).hover((m) => m.color("red")), Modifier.color("plum")];
    const isMore = mutableStateOf(false);
    const Page = () => Element("p", { modifier: isMore.value ? chain.then(later) : chain, text: "a" });
    // As on the server, which uses the same chain before.
    const { html, css } = renderToString(Page);
    document.getElementById(STYLE_ID)?.remove();
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = css;
    document.head.append(style);
    box.innerHTML = html;
    const p = box.querySelector("p")!;
    const insert = vi.spyOn(CSSStyleSheet.prototype, "insertRule");
    show(Page);
    expect([box.innerHTML, box.querySelector("p"), insert.mock.calls.length]).toEqual([html, p, 0]);
    isMore.value = true;
    flushSync();
    expect(insert.mock.calls.map(([rule]) => /\{color:(\w+)\}/.exec(rule)?.[1])).toEqual(["plum"]);
    const other = document.createElement("div");
    document.body.append(other);
    const second = renderComposable(other, () => Element("b", { modifier: chain.then(later) }));
    expect(insert).toHaveBeenCalledTimes(1);
    expect(other.querySelector("b")!.className.split(" ").sort()).toEqual(p.className.split(" ").sort());
    second.dispose();
    style.remove();
  });
});
