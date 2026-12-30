import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BasicButton, BasicDialog, BasicPage, BasicPagination, BasicText, createStringResources, DisposableEffect, Element, Embed, Modifier, mutableStateOf, flushSync, Link, LocalRouter, rememberNavigationBlocker, renderToString, type Router, rememberColorMode, rememberLocale, setColorMode } from "../src/framework.ts";
import { defineComposableElement, renderIsolated, Slot, type ComposableElement } from "../src/embed/index.ts";
import { LinkButton } from "../src/ui/index.ts";
import { isolated, lockForeignPage } from "../src/embed/isolated-styles.ts";
import { focusedNear, homeOf, parentOf, rootOf, targetNear } from "../src/host/root-of.ts";

// The simulated page has no layout and knows neither layers nor form fields made of elements: scripts in real browsers check those.
const box = () => document.body.appendChild(document.createElement("div"));
const inside = (element: globalThis.Element) => element.shadowRoot!;
const textOf = (element: globalThis.Element) => inside(element).querySelector("[data-k-page]")!.textContent;
const settled = () => new Promise<void>((done) => setTimeout(done));

beforeEach(() => {
  vi.spyOn(CSSStyleSheet.prototype, "insertRule").mockImplementation(() => 0);
});
afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("the styles of a page for one element in it", () => {
  it("mean the element where they said the page", () => {
    expect(isolated(":root{--a:1}")).toBe("[data-k-page]{--a:1}");
    expect(isolated("@media print{:root,[data-k-mode]{--a:1}}")).toBe("@media print{[data-k-page],[data-k-mode]{--a:1}}");
    expect(isolated("*{margin:0}body,h1{margin:0}html{color:red}")).toBe("*{margin:0}:where([data-k-page]),h1{margin:0}:where([data-k-page]){color:red}");
    expect(isolated(":root[data-theme=dark]{--a:1}")).toBe("[data-k-page][data-theme=dark]{--a:1}");
  });
  it("leave values and other names alone", () => {
    const css = ".a{font-family:var(--ui-fonts-body);grid-area:body}tbody{color:red}[data-body]{color:red}";
    expect(isolated(css)).toBe(css);
  });
  it("count from the text size of the browser and not from that of the page", () => {
    expect(isolated(".k1rem{font-size:clamp(2rem, 5vw, 3.5rem);margin:0 -1rem .5rem}")).toBe(
      ".k1rem{font-size:clamp(calc(2 * var(--k-rem)), 5vw, calc(3.5 * var(--k-rem)));margin:0 calc(-1 * var(--k-rem)) calc(.5 * var(--k-rem))}");
    expect(isolated("@media (min-width:48rem){.a{gap:1rem}}")).toBe("@media (min-width:48rem){.a{gap:calc(1 * var(--k-rem))}}");
  });
  it("give their fonts to the page, once", () => {
    const insert = vi.mocked(CSSStyleSheet.prototype.insertRule);
    const face = '@font-face{font-family:"Test";src:url("/test.woff2")}';
    expect(isolated(`@layer k.reset{${face}}`)).toBe("@layer k.reset{}");
    isolated(face);
    expect(insert.mock.calls.filter(([rule]) => rule === face)).toHaveLength(1);
  });
});

describe("renderIsolated()", () => {
  it("changes nothing outside of its element", async () => {
    document.body.innerHTML = "<p>Theirs</p>";
    const element = box();
    const [html, head] = [document.documentElement.cloneNode(false), document.head.innerHTML];
    const part = renderIsolated(element, () => BasicButton({ onClick: () => {}, modifier: Modifier.padding(8) }, () => BasicText("Ours")));
    expect(textOf(element)).toBe("Ours");
    expect(document.documentElement.cloneNode(false).isEqualNode(html)).toBe(true);
    expect(document.head.innerHTML).toBe(head);
    expect(document.body.innerHTML).toBe("<p>Theirs</p><div></div>");
    part.dispose();
    expect(inside(element).childNodes).toHaveLength(0);
  });

  it("can be used again on the same element, as React does in StrictMode", () => {
    const element = box();
    renderIsolated(element, () => BasicText("First")).dispose();
    renderIsolated(element, () => BasicText("Second"));
    expect(textOf(element)).toBe("Second");
  });

  it("shares state and one style sheet with the others, and has another sheet for another look", () => {
    const count = mutableStateOf(0);
    const [a, b, c] = [box(), box(), box()];
    for (const element of [a, b]) renderIsolated(element, () => BasicText(`Count ${count.value}`));
    renderIsolated(c, () => BasicText("Other"), { globalStyles: { p: { color: "red" } } });
    count.value = 1;
    flushSync();
    expect([textOf(a), textOf(b)]).toEqual(["Count 1", "Count 1"]);
    const [first, second, third] = [a, b, c].map((x) => inside(x).adoptedStyleSheets[0]);
    expect(first).toBe(second);
    expect(third).not.toBe(first);
  });

  it("puts new classes into its own style sheet, also when it runs again later", () => {
    const isWide = mutableStateOf(false);
    const own = { p: { color: "blue" } };
    const [a, b] = [box(), box()];
    renderIsolated(a, () => Element("p", { modifier: Modifier.width(isWide.value ? 401 : 400) }), { globalStyles: own });
    renderIsolated(b, () => BasicText("Other"));
    const insert = vi.mocked(CSSStyleSheet.prototype.insertRule);
    insert.mockClear();
    isWide.value = true;
    flushSync();
    expect(insert.mock.calls.filter(([rule]) => rule.includes("width:401px"))).toHaveLength(1);
    expect(insert.mock.contexts).toEqual([inside(a).adoptedStyleSheets[0]]);
  });

  it("is light on a page that does not say it can be dark, and follows one that does", async () => {
    let scheme = "normal";
    // Of the simulated page nothing is inherited.
    vi.spyOn(window, "getComputedStyle").mockImplementation(() => ({ colorScheme: scheme }) as CSSStyleDeclaration);
    const element = box();
    renderIsolated(element, () => BasicText("Text"));
    const mode = () => inside(element).querySelector("[data-k-page]")!.getAttribute("data-k-mode");
    expect(mode()).toBe("light");
    for (const [next, expected] of [["dark", "dark"], ["light dark", null], ["only light", "light"]]) {
      scheme = next!;
      document.documentElement.className = next!;
      await settled();
      expect(mode()).toBe(expected);
    }
    document.documentElement.removeAttribute("class");
  });

  it("does not read or write the color mode of the page", () => {
    document.documentElement.dataset.theme = "dark"; // of the page
    localStorage.clear();
    const element = box();
    renderIsolated(element, () => BasicText(rememberColorMode()));
    flushSync();
    expect(textOf(element)).toBe("system");
    setColorMode("dark");
    flushSync();
    expect(textOf(element)).toBe("dark");
    expect(inside(element).querySelector("[data-k-page]")!.getAttribute("data-k-mode")).toBe("dark");
    setColorMode("light");
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(localStorage).toHaveLength(0);
    setColorMode("system");
    delete document.documentElement.dataset.theme;
  });

  it("locks the page behind a dialog without touching what another build has written there", () => {
    const before = document.adoptedStyleSheets.length;
    const [first, second] = [lockForeignPage(), lockForeignPage()];
    expect(document.adoptedStyleSheets).toHaveLength(before + 2);
    first();
    expect(document.adoptedStyleSheets).toHaveLength(before + 1);
    second();
    expect(document.adoptedStyleSheets).toHaveLength(before);
    expect(document.documentElement.getAttribute("style")).toBeNull();
  });

  it("closes a dialog on a press next to its panel, and not on one inside", () => {
    const open = mutableStateOf(true);
    const element = box();
    renderIsolated(element, () => BasicDialog({ open: open.value, label: "Question", onDismissRequest: () => { open.value = false; } }, () => BasicText("Really?", { modifier: Modifier.attr("data-q", "") })));
    const press = (target: globalThis.Element) => {
      for (const type of ["pointerdown", "click"]) target.dispatchEvent(new MouseEvent(type, { bubbles: true, composed: true }));
    };
    press(inside(element).querySelector("[data-q]")!);
    expect(open.value).toBe(true);
    press(inside(element).querySelector("dialog")!);
    expect(open.value).toBe(false);
  });
});

describe("a guest on the page", () => {
  it("has links that the browser opens, with the check of every other link", () => {
    const element = box();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("DEV", false);
    renderIsolated(element, () => {
      for (const href of ["/prices", "https://example.com", "java\nscript:alert(1)"]) Link({ href }, () => BasicText(href));
    });
    vi.unstubAllEnvs();
    expect([...inside(element).querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual(["/prices", "https://example.com", null]);
    expect(error).toHaveBeenCalledOnce();
  });

  const DISGUISES = ["javascript:alert(1)", " \u0001JaVaScRiPt:alert(1)", "java\n\tscript:alert(1)", "\u0000javascript\r:alert(1)"];

  it("refuses an address that would run a script, wherever a part takes one", () => {
    const tag = "test-element-address";
    let router!: Router;
    defineComposableElement(tag, { properties: { to: "" } }, ({ to }) => {
      router = LocalRouter.current;
      Link({ href: to }, () => BasicText("Link"));
      LinkButton({ href: to }, () => BasicText("Button"));
      BasicPagination({ label: "Pages", page: 1, pageCount: 3, hrefFor: () => to }, () => BasicPage({ to: 2, label: "Page 2" }, () => BasicText("2")));
    });
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const go = [vi.spyOn(location, "assign").mockImplementation(() => {}), vi.spyOn(location, "replace").mockImplementation(() => {})];
    vi.stubEnv("DEV", false);
    try {
      for (const address of ["/safe", ...DISGUISES]) {
        const element = document.body.appendChild(document.createElement(tag));
        element.setAttribute("to", address);
        flushSync();
        const found = [...inside(element).querySelectorAll("a")].map((x) => x.getAttribute("href")).filter(Boolean);
        expect(found.every((x) => x === "/safe"), JSON.stringify(address)).toBe(true);
        expect(found).toHaveLength(address === "/safe" ? 3 : 0);
        // The simulated page complains about every frame, so this one is only written.
        expect(renderToString(() => Embed({ src: address, title: "Map" })).html.includes("src=")).toBe(address === "/safe");
        element.remove();
      }
    } finally {
      vi.unstubAllEnvs();
    }
    expect(error).toHaveBeenCalled();
    for (const address of DISGUISES) {
      expect(() => router.navigate(address)).toThrow("javascript:");
      expect(() => router.navigate(address, { replace: true })).toThrow("javascript:");
      expect(() => router.back(address)).toThrow("javascript:");
    }
    for (const spy of go) expect(spy).not.toHaveBeenCalled();
    router.navigate("/prices");
    router.back("/home");
    expect(go.map((spy) => spy.mock.calls)).toEqual([[["/prices"]], [["/home"]]]);
  });

  it("has a router whose values fit the page around it", async () => {
    document.body.innerHTML = '<section lang="id"><div></div></section>';
    let router!: Router;
    renderIsolated(document.querySelector("section > div")!, () => { router = LocalRouter.current; });
    expect([router.isNavigating, router.locale, router.locales, router.match.path, router.match.locale]).toEqual([false, "id", ["id"], location.pathname, "id"]);
    expect(await router.refresh()).toBeUndefined();
  });

  it("can hold back closing the tab while something is not saved", () => {
    const warns = () => !dispatchEvent(new Event("beforeunload", { cancelable: true }));
    const element = box();
    const part = renderIsolated(element, () => { rememberNavigationBlocker(true); });
    expect(warns()).toBe(true);
    part.dispose();
    expect(warns()).toBe(false);
  });

  it("shows its texts in the language of the page, also those that are downloaded", async () => {
    document.body.innerHTML = '<section lang="id-ID"><div></div></section>';
    const element = document.querySelector("section > div")!;
    const { stringResource } = createStringResources({ default: { home: "Home" }, translations: { id: async () => ({ default: { home: "Beranda" } }) } });
    renderIsolated(element, () => BasicText(stringResource("home")));
    expect(textOf(element)).toBe("Home");
    await settled();
    flushSync();
    expect(textOf(element)).toBe("Beranda");
  });

  it("speaks the language of the page around it", () => {
    document.body.innerHTML = '<section lang="id-ID"><div></div></section>';
    const element = document.querySelector("section > div")!;
    renderIsolated(element, () => BasicText(rememberLocale()));
    expect(textOf(element)).toBe("id-ID");
  });
});

describe("looking for something from inside a shadow root", () => {
  const nested = () => {
    const element = box();
    const root = element.attachShadow({ mode: "open" });
    root.innerHTML = '<div data-k-page><button id="x">In</button></div>';
    return { element, root, button: root.querySelector("button")! };
  };
  it("finds the focus, ids, and the target of an event", () => {
    const { element, root, button } = nested();
    button.focus();
    expect(focusedNear(button)).toBe(button);
    expect(focusedNear(document.body)).toBe(element);
    expect(rootOf(button)).toBe(root);
    expect(rootOf(null)).toBe(document);
    const seen: Node[] = [];
    const listen = (e: Event) => { seen.push(targetNear(e, button)); };
    document.addEventListener("click", listen, { once: true });
    button.dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true }));
    document.addEventListener("click", listen, { once: true });
    document.body.click();
    expect(seen).toEqual([button, document.body]);
  });
  it("finds the way out, and the place that stands for <body>", () => {
    const { element, button } = nested();
    const page = button.parentElement!;
    expect(parentOf(page)).toBe(element);
    expect(parentOf(document.documentElement)).toBeNull();
    expect(homeOf(button)).toBe(page);
    expect(homeOf(element)).toBe(document.body);
  });
});

describe("defineComposableElement()", () => {
  let count = 0;
  const newTag = () => `test-element-${++count}`;
  const add = <E extends HTMLElement>(html: string): E => {
    document.body.insertAdjacentHTML("beforeend", html);
    return document.body.lastElementChild as E;
  };

  it("reads attributes by the type of the usual value, and never as HTML", () => {
    const tag = newTag();
    defineComposableElement(tag, { properties: { heading: "None", maxPrice: 10, isOpen: false, isPublic: true } }, (e) => {
      BasicText(JSON.stringify([e.heading, e.maxPrice, e.isOpen, e.isPublic]));
    });
    const shown = (attributes: string) => JSON.parse(textOf(add(`<${tag} ${attributes}></${tag}>`))!);
    expect(shown("")).toEqual(["None", 10, false, true]);
    expect(shown('heading="7" max-price="7.5" is-open is-public="false"')).toEqual(["7", 7.5, true, false]);
    expect(shown('max-price="cheap" is-open="false"')).toEqual(["None", 10, false, true]);
    expect(shown('max-price=""')).toEqual(["None", 10, false, true]);
    expect(shown('heading="<img src=x onerror=alert(1)>"')[0]).toBe("<img src=x onerror=alert(1)>");
    expect(inside(document.body.lastElementChild!).querySelector("img")).toBeNull();
  });

  it("follows attributes and properties, and gives an attribute that goes its usual value back", () => {
    const tag = newTag();
    defineComposableElement(tag, { properties: { value: 1, items: [] as string[] } }, (e) => BasicText(`${e.value} ${e.items.join()}`));
    const element = add<ComposableElement<{ value: number; items: string[] }>>(`<${tag} value="2" items="nothing"></${tag}>`);
    expect(textOf(element)).toBe("2 ");
    element.value = "3" as never;
    element.items = ["a", "b"];
    flushSync();
    expect(textOf(element)).toBe("3 a,b");
    expect(element.value).toBe(3);
    element.removeAttribute("value");
    flushSync();
    expect(textOf(element)).toBe("1 a,b");
  });

  it("comes to life in a page that had it before, with what was set in the meantime", () => {
    const tag = newTag();
    const element = add<any>(`<${tag} value="2">Later</${tag}>`);
    element.value = 5;
    defineComposableElement(tag, { properties: { value: 1 } }, (e) => BasicText(`Value ${e.value}`));
    expect(textOf(element)).toBe("Value 5");
    element.value = 6;
    flushSync();
    expect(textOf(element)).toBe("Value 6");
  });

  it("tells the page about events, and hears when it says no", () => {
    const tag = newTag();
    const answers: boolean[] = [];
    defineComposableElement(tag, { events: {} as { rate: number; close: void } }, (e) => {
      BasicButton({ onClick: () => { answers.push(e.emit("rate", 4), e.emit("close")); } }, () => BasicText("Rate"));
    });
    const element = add(`<${tag}></${tag}>`);
    const heard: unknown[] = [];
    document.body.addEventListener("rate", (e) => { heard.push((e as CustomEvent).detail, e.target); e.preventDefault(); }, { once: true });
    inside(element).querySelector("button")!.click();
    expect(heard).toEqual([4, element]);
    expect(answers).toEqual([false, true]);
  });

  it("stays when it is moved, and cleans up when it is gone", async () => {
    const tag = newTag();
    const log: string[] = [];
    defineComposableElement(tag, {}, () => {
      DisposableEffect(true, () => { log.push("start"); return () => log.push("end"); });
      BasicText("Text");
    });
    const element = add(`<${tag}></${tag}>`);
    box().append(element);
    await settled();
    expect(log).toEqual(["start"]);
    element.remove();
    await settled();
    expect(log).toEqual(["start", "end"]);
    document.body.append(element);
    expect(log).toEqual(["start", "end", "start"]);
    expect(textOf(element)).toBe("Text");
  });

  it("has places for what the page wrote inside, and leaves that on the page", () => {
    const tag = newTag();
    defineComposableElement(tag, {}, () => {
      Slot({ name: "title" });
      Slot(() => BasicText("Nothing"));
    });
    const element = add(`<${tag}><b slot="title">Title</b> Rest</${tag}>`);
    const slots = [...inside(element).querySelectorAll("slot")];
    expect(slots.map((slot) => [slot.getAttribute("name"), slot.textContent])).toEqual([["title", ""], [null, "Nothing"]]);
    expect(element.innerHTML).toBe('<b slot="title">Title</b> Rest');
  });

  it("keeps the first one when a page has the script twice", () => {
    const tag = newTag();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    defineComposableElement(tag, {}, () => BasicText("First"));
    defineComposableElement(tag, {}, () => BasicText("Second"));
    expect(textOf(add(`<${tag}></${tag}>`))).toBe("First");
    expect(warn).toHaveBeenCalledOnce();
  });

  it("refuses names that every element has, and a field without a value", () => {
    expect(() => defineComposableElement(newTag(), { properties: { title: "" } }, () => {})).toThrow('every element has "title" already');
    expect(() => defineComposableElement(newTag(), { properties: { emit: "" } }, () => {})).toThrow('"emit"');
    expect(() => defineComposableElement(newTag(), { formField: true }, () => {})).toThrow('needs a property "value"');
  });
});
