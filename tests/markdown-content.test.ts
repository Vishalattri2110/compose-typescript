import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Element, flushSync, Modifier, mutableStateOf, type Content } from "../src/framework.ts";
import { allEntities, BasicMarkdown, headingsOf, parseMarkdown, rememberMarkdown, textOf, type BasicMarkdownProps, type MarkdownDocument } from "../src/markdown/index.ts";
import { isAllowedAddress, MARKDOWN_SCHEMES } from "../src/markdown/content/safe-addresses.ts";
import { observeRuns } from "../src/runtime/composer.ts";
import { Markdown as MaterialMarkdown } from "../src/material/markdown/index.ts";
import { Markdown as UiMarkdown } from "../src/ui/markdown/index.ts";
import { inPieces, makeAnswer } from "./markdown-answer.ts";
import { closePages, exported, showPage } from "./markdown-page.ts";
import { randomFrom, randomText } from "./markdown-random.ts";

afterEach(() => {
  observeRuns(null);
  closePages();
  vi.restoreAllMocks();
});
const draw = (text: string, props?: BasicMarkdownProps) => showPage(() => BasicMarkdown(parseMarkdown(text), props));
const SYSTEMS = [["no look", BasicMarkdown], ["Compose UI", UiMarkdown], ["Compose Material", MaterialMarkdown]] as [string, (document: MarkdownDocument, props?: BasicMarkdownProps) => void][];

describe("BasicMarkdown", () => {
  it("makes real elements that say what they are", () => {
    const box = draw("# A *b*\n\nc **d** `e` ~~f~~ [g](https://h.i \"j\")  \nk\n\n> l\n\n3. m\n4. n\n\n- o\n  - p\n\n---\n\n```ts\nq < r\n```\n\n![s](https://t.u/v.png \"w\")");
    const h1 = box.querySelector("h1")!;
    expect([h1.id, h1.textContent, h1.querySelector("em")?.textContent]).toEqual(["a-b", "A b", "b"]);
    expect(box.querySelector("p")!.textContent).toBe("c d e f gk");
    expect(["strong", "code", "del", "a", "br"].map((tag) => box.querySelector(`p ${tag}`)?.textContent)).toEqual(["d", "e", "f", "g", ""]);
    expect([box.querySelector("a")!.getAttribute("href"), box.querySelector("a")!.title]).toEqual(["https://h.i", "j"]);
    expect(box.querySelector("blockquote p")!.textContent).toBe("l");
    expect([box.querySelector("ol")!.getAttribute("start"), box.querySelectorAll("ol > li").length]).toEqual(["3", 2]);
    // Items without empty lines between them have no paragraphs.
    expect([box.querySelectorAll("li p").length, box.querySelector("ul ul li")!.textContent]).toEqual([0, "p"]);
    expect(box.querySelector("hr")).not.toBeNull();
    expect([box.querySelector("pre code")!.textContent, box.querySelector("pre code")!.getAttribute("data-language"), box.querySelector("pre")!.dir]).toEqual(["q < r", "ts", "ltr"]);
    const img = box.querySelector("img")!;
    expect([img.getAttribute("src"), img.alt, img.title, img.getAttribute("loading")]).toEqual(["https://t.u/v.png", "s", "w", "lazy"]);
  });

  it("makes tables that screen readers can read and that scroll by themselves", () => {
    const box = draw("|a|*b*||\n|:-|:-:|--|\n|c|d|e|");
    const region = box.querySelector("[role=region]")!;
    expect([region.getAttribute("aria-label"), region.getAttribute("tabindex")]).toEqual(["a, b", "0"]);
    expect([...box.querySelectorAll("th")].map((th) => [th.scope, th.textContent])).toEqual([["col", "a"], ["col", "b"]]);
    // The third column has no name, and a header without words would be read as one.
    expect(box.querySelectorAll("thead td")).toHaveLength(1);
    expect([...box.querySelectorAll("tbody td")].map((td) => td.textContent)).toEqual(["c", "d", "e"]);
  });

  it("names the box of a task by its text", () => {
    const box = draw("- [x] a [b](/c)\n- [ ] d\n  - e");
    const boxes = [...box.querySelectorAll("input")];
    expect(boxes.map((input) => [input.type, input.checked, input.disabled, input.labels![0].textContent])).toEqual([["checkbox", true, true, "a b"], ["checkbox", false, true, "d"]]);
    // Safari takes the role away together with the markers.
    expect(box.querySelector("ul")!.getAttribute("role")).toBe("list");
    expect(box.querySelector("label ul")).toBeNull();
  });

  it("follows the direction of what is written", () => {
    const box = draw("مرحبا بكم\n\nhello\n\n- مرحبا\n\n  a\n\n> *שלום*\n\n1. 1\n\n|مرحبا|\n|-|");
    expect([...box.querySelectorAll("p")].every((p) => p.dir === "auto")).toBe(true);
    expect(["ul", "blockquote", "ol", "table"].map((tag) => box.querySelector(tag)!.getAttribute("dir"))).toEqual(["rtl", "rtl", null, "rtl"]);
  });

  it.each(SYSTEMS)("puts columns, dots, and code where they belong in Arabic: %s", (_name, Markdown) => {
    const box = showPage(() => Markdown(parseMarkdown("مرحبا `code()`\n\n- مرحبا\n\n|مرحبا|b|\n|-|-|\n|c|d|")));
    expect([box.querySelector("p code"), box.querySelector("ul"), box.querySelector("table")!.closest("[dir]")].map((el) => el!.getAttribute("dir"))).toEqual(["ltr", "rtl", "rtl"]);
  });

  it("begins with another heading when the page has a title", () => {
    const box = draw("# a\n\n## b\n\n###### c", { headingLevel: 2 });
    expect([...box.querySelectorAll("h1,h2,h3,h4,h5,h6")].map((h) => h.tagName)).toEqual(["H2", "H3", "H6"]);
  });

  it("goes through the router for links within the site", () => {
    const hrefs = [...draw("[a](/about#x) [b](#c) [d](https://e.f) [g](h.md) [i](//j.k)").querySelectorAll("a")].map((a) => a.getAttribute("href"));
    expect(hrefs).toEqual(["/ar/about#x", "#c", "https://e.f", "h.md", "//j.k"]);
  });

  it("can be styled without replacing anything", () => {
    const box = draw("# a\n\n## b\n\n|c|\n|-|\n|d|", { modifier: Modifier.attr("data-all", ""), modifiers: { heading: ({ level }) => Modifier.attr("data-level", level), cell: Modifier.attr("data-cell", ""), tableFrame: Modifier.attr("data-frame", "") } });
    expect([...box.querySelectorAll("[data-all] > [data-level]")].map((h) => h.getAttribute("data-level"))).toEqual(["1", "2"]);
    expect(box.querySelector("[data-frame] [data-cell]")!.textContent).toBe("d");
  });
});

describe("HTML in the text", () => {
  const HTML = "a <img src=x onerror=alert(1)> <b>c</b>\n\n<script>alert(1)</script>\n\n<div onclick=\"d()\">\n*e*\n</div>\n\n<!-- f -->";
  it.each(SYSTEMS)("is shown as text: %s", (_name, Markdown) => {
    const box = showPage(() => Markdown(parseMarkdown(HTML)));
    expect(box.querySelectorAll("img,script,b,[onclick],em")).toHaveLength(0);
    for (const part of ["<img src=x onerror=alert(1)>", "<script>alert(1)</script>", "<div onclick=\"d()\">\n*e*\n</div>", "<!-- f -->"]) expect(box.textContent).toContain(part);
    expect(exported(() => Markdown(parseMarkdown(HTML))).html).not.toMatch(/<(img|script|b)\b|<!--/);
  });
  it("can be left out", () => expect(draw(HTML, { components: { html: () => {}, inlineHtml: () => {} } }).textContent).toBe("a  c"));
  it("never becomes a string of HTML in the code", () => {
    const folders = ["markdown", "ui/markdown", "material/markdown"].map((name) => join(import.meta.dirname, "../src", name));
    const sources = folders.flatMap((folder) => readdirSync(folder, { recursive: true }).map(String).filter((file) => file.endsWith(".ts")).map((file) => readFileSync(join(folder, file), "utf8")));
    expect(sources.length).toBeGreaterThan(20);
    expect(sources.filter((code) => /innerHTML|insertAdjacentHTML|DOMParser|createContextualFragment|\beval\b|new Function/.test(code))).toEqual([]);
  });
});

describe("addresses", () => {
  it.each(["javascript:alert(1)", "JaVaScRiPt:a", "java\tscript:a", "\u0001javascript:a", " javascript:a", "java\nscript:a", "\u00a0javascript:a", "vbscript:a", "data:text/html,a", "blob:https://a.b/c", "file:///etc", "intent:a", "a b:c", "12:30", "\u200bjavascript:a"])("are refused: %j", (address) =>
    expect(isAllowedAddress(address, MARKDOWN_SCHEMES)).toBe(false));
  it.each(["https://a.b", "HTTP://a.b", "mailto:a@b.c", "tel:+62", "/a:b", "#a:b", "?a:b", "a/b:c", "../a", "", "//a.b", "über.html"])("are allowed: %j", (address) => expect(isAllowedAddress(address, MARKDOWN_SCHEMES)).toBe(true));

  it.each(SYSTEMS)("that are refused take only their own link away: %s", (_name, Markdown) => {
    const text = "[a](javascript:alert(1)) [*b*](java&#115;cript&colon;x) [c](<java\tscript:x>) <javascript:d> [e][f] ![g](javascript:h) ![i](data:image/svg+xml,j) [k](https://l.m)\n\n[f]: vbscript:n";
    const box = showPage(() => Markdown(parseMarkdown(text, { entities: allEntities })));
    expect([...box.querySelectorAll("a")].map((a) => a.textContent)).toEqual(["k"]);
    expect(box.querySelectorAll("img")).toHaveLength(0);
    expect(box.querySelector("p")!.textContent).toBe("a b c javascript:d e g i k");
    expect(box.querySelector("em")!.textContent).toBe("b");
  });
  it("can be others", () => {
    expect([...draw("[a](sms:1) [b](https://c.d) ![e](/f.png)", { schemes: ["sms"] }).querySelectorAll("a,img")].map((el) => el.tagName)).toEqual(["A", "IMG"]);
  });
  it("go to a component only when they are allowed", () => {
    const link = vi.fn((_node: unknown, content: Content) => Element("mark", {}, content));
    const box = draw("[a](javascript:b) [c](/d)", { components: { link } });
    expect(link.mock.calls.map(([node]) => (node as { href: string }).href)).toEqual(["/d"]);
    expect(box.querySelector("mark")!.textContent).toBe("c");
  });

  it("never break the page, whatever they are", () => {
    const random = randomFrom(11);
    const signs = ["http:", "https://", "//", "/", "\\", "[", "%", "%zz", "@", ":", "#", "?", "=", "&", "..", "\u0000", "é", "\ud800", "a", " ", "mailto:", "javascript:", "::1", "]"];
    for (let i = 0; i < 400; i++) {
      const href = Array.from({ length: 1 + random(6) }, () => signs[random(signs.length)]).join("");
      const box = showPage(() => BasicMarkdown({ type: "document", children: [{ type: "paragraph", children: [{ type: "link", href, children: [{ type: "text", text: "a" }] }, { type: "image", src: href, alt: "b" }, { type: "text", text: "c" }] }] }));
      expect(box.textContent, JSON.stringify(href)).toMatch(/^ab?c$/);
      box.querySelector("a")?.dispatchEvent(new Event("pointerenter"));
      closePages();
    }
  });
});

describe("components", () => {
  it("take the place of every element, and get what was read", () => {
    const seen: string[] = [];
    const wrap = (name: string) => (_node: unknown, content: Content) => { seen.push(name); Element("div", { attrs: { "data-name": name } }, content); };
    const alone = (name: string) => () => { seen.push(name); Element("div", { attrs: { "data-name": name } }); };
    const text = "# a\n\nb *c* **d** ~~e~~ `f` [g](/h) ![i](/j) <k>\n\n> l\n\n- [x] m\n\n---\n\n    n\n\n<p>\n\n|o|\n|-|\n|p|";
    const box = draw(text, { components: {
      heading: wrap("heading"), paragraph: wrap("paragraph"), quote: wrap("quote"), list: wrap("list"), item: wrap("item"), link: wrap("link"), emphasis: wrap("emphasis"), strong: wrap("strong"), strike: wrap("strike"),
      checkbox: alone("checkbox"), code: alone("code"), divider: alone("divider"), html: alone("html"), image: alone("image"), codeSpan: alone("codeSpan"), inlineHtml: alone("inlineHtml"),
      table: (table, cells) => { seen.push("table"); Element("div", { attrs: { "data-name": "table" } }, () => { cells.head(0); table.rows.forEach((_, row) => cells.cell(row, 0)); }); },
    } });
    expect(new Set(seen)).toEqual(new Set(["heading", "paragraph", "quote", "list", "item", "link", "emphasis", "strong", "strike", "checkbox", "code", "divider", "html", "image", "codeSpan", "inlineHtml", "table"]));
    expect(box.querySelectorAll("h1,p,blockquote,ul,li,a,em,strong,del,code,img,pre,table,hr,input")).toHaveLength(0);
    expect(box.querySelector("[data-name=table]")!.textContent).toBe("op");
  });
  it("get the level that is shown", () => {
    const levels: number[] = [];
    draw("# a\n\n## b", { headingLevel: 3, components: { heading: ({ level }, content) => { levels.push(level); Element("div", {}, content); } } });
    expect(levels).toEqual([3, 4]);
  });
  it.each(SYSTEMS)("draw code, with a highlighter as well: %s", (_name, Markdown) => {
    const box = showPage(() => Markdown(parseMarkdown("```ts\nconst a = 1;\n```"), { highlight: (code, language) => Element("mark", { text: `${language}|${code}` }) }));
    expect(box.querySelector("pre code mark")!.textContent).toBe("ts|const a = 1;");
  });
});

describe("headingsOf() and textOf()", () => {
  it("read what a table of contents needs", () => {
    const document = parseMarkdown("# a `b`\n\n> ## c\n\n- ### d ![e](/f)\n\n## a b");
    expect(headingsOf(document)).toEqual([{ id: "a-b", level: 1, text: "a b" }, { id: "c", level: 2, text: "c" }, { id: "d-e", level: 3, text: "d e" }, { id: "a-b-1", level: 2, text: "a b" }]);
    const box = showPage(() => BasicMarkdown(document));
    for (const { id, text } of headingsOf(document)) expect(box.querySelector(`[id="${id}"]`)!.textContent + (id === "d-e" ? "e" : "")).toBe(text);
  });
  it("read what is to be seen", () => expect(textOf(parseMarkdown("a **b**  \n[c](/d) <e>\n\n- f\n- g\n\n|h|i|\n|-|-|\n|j|k|").children).trim()).toBe("a b\nc \nf\ng\nh i\nj k"));
});

/** The order of attributes says nothing. */
const elementsIn = (box: Element) => [...box.querySelectorAll("*")].map((el) =>
  [el.tagName, ...[...el.attributes].map(({ name, value }) => `${name}=${name === "class" ? value.split(" ").sort().join(" ") : value}`).sort(), el.children.length ? "" : el.textContent]);

describe("exported HTML", () => {
  const text = `${makeAnswer(4000)}\n\n<b>x</b> [y](javascript:z) مرحبا`;
  it.each(SYSTEMS)("is what the browser takes over, element by element: %s", (_name, Markdown) => {
    const errors = vi.spyOn(console, "error");
    const page = () => Markdown(parseMarkdown(text), { headingLevel: 2 });
    const { html } = exported(page);
    const before = document.createElement("div");
    before.innerHTML = html;
    const box = showPage(page, html);
    expect(elementsIn(box)).toEqual(elementsIn(before));
    expect(errors).not.toHaveBeenCalled();
    closePages();
    // And a page that begins empty looks the same.
    before.querySelectorAll("[checked]").forEach((input) => input.removeAttribute("checked")); // a property, when the browser makes it
    expect(elementsIn(showPage(page))).toEqual(elementsIn(before));
  });
  it.each(SYSTEMS)("takes the same elements, and makes none anew: %s", (_name, Markdown) => {
    const page = () => Markdown(parseMarkdown(text));
    const create = vi.spyOn(document, "createElement");
    const { html } = exported(page);
    create.mockClear();
    showPage(page, html);
    // Only the box of the test itself.
    expect(create).toHaveBeenCalledTimes(1);
  });
  it.each(SYSTEMS)("is there for any text, also for one that goes to its limits: %s", (_name, Markdown) => {
    const random = randomFrom(21);
    for (let i = 0; i < 60; i++) expect(() => exported(() => Markdown(parseMarkdown(randomText(random))))).not.toThrow();
    const deep = parseMarkdown(`${"> - ".repeat(60)}${"*a **a ".repeat(500)}b${" a** a*".repeat(500)}`);
    expect(deep.limited).toEqual(["depth"]);
    expect(exported(() => Markdown(deep)).html).toContain("b");
  });
});

describe("a text that grows on the page", () => {
  it.each(SYSTEMS)("runs only what changed again: %s", (_name, Markdown) => {
    const text = mutableStateOf("");
    // Written anew each time, as in an app.
    const Page = () => Markdown(rememberMarkdown(text.value, { isGrowing: true }), { components: { inlineHtml: () => {} } });
    const box = showPage(() => Page());
    const answer = makeAnswer(6000);
    const pieces = inPieces(answer, 20);
    const counts: number[] = [];
    const names: string[] = [];
    for (const [i, piece] of pieces.entries()) {
      if (i === pieces.length - 60) observeRuns((fn) => names.push(fn.name));
      const first = box.querySelector("p");
      text.value += piece;
      flushSync();
      if (i > pieces.length - 60) counts.push(names.length);
      if (first) expect(box.querySelector("p")).toBe(first);
    }
    // One long page has hundreds of elements. A piece touches a few.
    const perPiece = counts.map((count, i) => count - (counts[i - 1] ?? 0)).sort((a, b) => a - b);
    expect(box.querySelectorAll("*").length).toBeGreaterThan(400);
    expect(perPiece[perPiece.length >> 1]).toBeLessThan(60);
  });

  it("ends as it would have been drawn at once", () => {
    const text = mutableStateOf("");
    const isGrowing = mutableStateOf(true);
    const answer = `${makeAnswer(3000)} **open`;
    const Page = () => UiMarkdown(rememberMarkdown(text.value, { isGrowing: isGrowing.value }));
    const box = showPage(() => Page());
    for (const piece of inPieces(answer, 33)) {
      text.value += piece;
      flushSync();
    }
    isGrowing.value = false;
    flushSync();
    const now = box.innerHTML;
    closePages();
    expect(now).toBe(showPage(() => UiMarkdown(parseMarkdown(answer))).innerHTML);
  });
});
