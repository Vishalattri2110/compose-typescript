// @vitest-environment node
import { describe, expect, it } from "vitest";
import { allEntities, commonEntities, parseMarkdown, type MarkdownBlock, type MarkdownNode } from "../src/markdown/index.ts";
import { inlineHtml, markdownHtml } from "./markdown-html.ts";

const html = (text: string, options?: Parameters<typeof parseMarkdown>[1]) => markdownHtml(parseMarkdown(text, options)).trim();
const line = (text: string) => { const [block] = parseMarkdown(text).children; return block.type === "paragraph" ? inlineHtml(block.children) : expect.fail("no paragraph"); };
const depthOf = (node: MarkdownNode | MarkdownBlock[]): number => {
  const inside = Array.isArray(node) ? node : "children" in node ? node.children : "items" in node ? node.items : [];
  return inside.length ? 1 + Math.max(...inside.map((child) => depthOf(child))) : 0;
};

describe("parseMarkdown", () => {
  it("gives plain data that survives JSON", () => {
    const document = parseMarkdown("# A *b*\n\n1. c\n2. [d](/e \"f\")\n\n```ts file.ts\ng\n```\n\n|h|i|\n|:-|-:|\n|j|\n\n- [x] k\n\n3. l");
    expect(JSON.parse(JSON.stringify(document))).toEqual(document);
    expect(document).toEqual({ type: "document", children: [
      { type: "heading", level: 1, id: "a-b", children: [{ type: "text", text: "A " }, { type: "emphasis", children: [{ type: "text", text: "b" }] }] },
      { type: "list", isOrdered: true, isLoose: false, items: [{ type: "item", children: [{ type: "paragraph", children: [{ type: "text", text: "c" }] }] }, { type: "item", children: [{ type: "paragraph", children: [{ type: "link", href: "/e", title: "f", children: [{ type: "text", text: "d" }] }] }] }] },
      { type: "code", text: "g", language: "ts", meta: "file.ts" },
      { type: "table", align: ["start", "end"], head: [[{ type: "text", text: "h" }], [{ type: "text", text: "i" }]], rows: [[[{ type: "text", text: "j" }], []]] },
      { type: "list", isOrdered: false, isLoose: false, items: [{ type: "item", isChecked: true, children: [{ type: "paragraph", children: [{ type: "text", text: "k" }] }] }] },
      { type: "list", isOrdered: true, start: 3, isLoose: false, items: [{ type: "item", children: [{ type: "paragraph", children: [{ type: "text", text: "l" }] }] }] },
    ] });
  });
  it("reads all kinds of line ends, and nothing at all", () => {
    expect(parseMarkdown("a\r\n\r\n- b\rc\n")).toEqual(parseMarkdown("a\n\n- b\nc"));
    expect(parseMarkdown("")).toEqual({ type: "document", children: [] });
  });
});

describe("ids of headings", () => {
  const ids = (text: string, idPrefix?: string) => parseMarkdown(text, { idPrefix }).children.flatMap((block) => (block.type === "heading" ? [block.id] : []));
  it("come from their text, in every alphabet, and only once", () => {
    expect(ids("# What `remember` keeps!\n# Über uns\n# مرحبا بكم\n# 日本語\n# !?\n# ?")).toEqual(["what-remember-keeps", "über-uns", "مرحبا-بكم", "日本語", "section", "section-1"]);
    expect(ids("# a\n# a 1\n# a\n# a\n> # a")).toEqual(["a", "a-1", "a-2", "a-3"]);
    expect(ids("# constructor\n# constructor")).toEqual(["constructor", "constructor-1"]);
  });
  it("can have something in front", () => expect(ids("# a\n# a", "post-1-")).toEqual(["post-1-a", "post-1-a-1"]));
});

describe("entities", () => {
  it("are those of HTML 4, or all when they are given", () => {
    expect(line("&nbsp;&copy;&rarr;&apos;&#8364;&#x1F600;")).toBe("\u00a0©→'€😀");
    expect(line("&HilbertSpace; &nope; &copy")).toBe("&amp;HilbertSpace; &amp;nope; &amp;copy");
    expect(html("&HilbertSpace;", { entities: allEntities })).toBe("<p>ℋ</p>");
    expect(["semi", "comma", "Tab", "NewLine", "fjlig", "zwnj", "AElig", "bne"].map(allEntities)).toEqual([";", ",", "\t", "\n", "fj", "\u200c", "Æ", "=⃥"]);
    expect(commonEntities("constructor") ?? allEntities("constructor")).toBeUndefined();
  });
  it("have the same characters in both lists", () => {
    const names = "nbsp yuml quot amp lt gt apos OElig euro alpha Omega thetasym bull hellip larr hArr forall there4 lang rang diams".split(" ");
    for (const name of names) expect(commonEntities(name), name).toBe(allEntities(name));
  });
  it("that are no characters become the sign for that", () => expect(line("&#0; &#xD800; &#x110000;")).toBe("\ufffd \ufffd \ufffd"));
});

describe("addresses without < and >", () => {
  it.each([
    ["see www.example.com.", 'see <a href="http://www.example.com">www.example.com</a>.'], ["example.com and a.b are none", "example.com and a.b are none"], ["(https://a.b/c_(d))", '(<a href="https://a.b/c_(d)">https://a.b/c_(d)</a>)'],
    ["*https://a.b/c*", '<em><a href="https://a.b/c">https://a.b/c</a></em>'], ["xhttps://a.b https://a", "xhttps://a.b https://a"], ["ftp://a.b HTTP://a.b", '<a href="ftp://a.b">ftp://a.b</a> <a href="HTTP://a.b">HTTP://a.b</a>'],
    ["https://a_b.c https://a.b_c https://a_b.c.d", 'https://a_b.c https://a.b_c <a href="https://a_b.c.d">https://a_b.c.d</a>'], ["me@example.com, a@b, a@b.c-", '<a href="mailto:me@example.com">me@example.com</a>, a@b, a@b.c-'],
    ["[see https://a.b]", '[see <a href="https://a.b">https://a.b</a>]'], ["[https://a.b *me@a.b*](/u)", '<a href="/u">https://a.b <em>me@a.b</em></a>'], ["![https://a.b](/u)", '<img src="/u" alt="https://a.b" />'], ["`https://a.b`", "<code>https://a.b</code>"], ["javascript://a.b", "javascript://a.b"],
  ])("%s", (text, expected) => expect(line(text)).toBe(expected));
  it("stay text when they should", () => expect(html("https://a.b www.a.b me@a.b", { linksAddresses: false })).toBe("<p>https://a.b www.a.b me@a.b</p>"));
});

describe("limits", () => {
  it("say when something was too much, and nothing otherwise", () => {
    expect(parseMarkdown("a").limited).toBeUndefined();
    expect(parseMarkdown("abc", { maxLength: 2 })).toEqual({ type: "document", limited: ["length"], children: [{ type: "paragraph", children: [{ type: "text", text: "ab" }] }] });
    expect(parseMarkdown("a".repeat(200_001)).limited).toEqual(["length"]);
  });
  it.each([["quotes", "> ".repeat(500) + "a"], ["lists", "- ".repeat(500) + "a"], ["marks", "*a **a ".repeat(500) + "b" + " a** a*".repeat(500)], ["both", `${"> - ".repeat(60)}${"*a **a ".repeat(500)}b${" a** a*".repeat(500)}`]])("stop %s inside of each other, and keep the text", (_name, text) => {
    const document = parseMarkdown(text);
    expect(document.limited).toEqual(["depth"]);
    expect(depthOf(document.children)).toBeLessThan(310);
    expect(JSON.stringify(document)).toContain(text.includes("b") ? "b" : "a");
  });
  it("stop tables with many columns and short rows, and keep their text", () => {
    const document = parseMarkdown(`${"|a".repeat(100)}|\n${"|-".repeat(100)}|\n${"b\n".repeat(20)}`, { maxCells: 1000 });
    expect(document.limited).toEqual(["cells"]);
    const [table, rest] = document.children;
    expect(table.type === "table" && table.rows).toHaveLength(9);
    expect(rest).toEqual({ type: "paragraph", children: [{ type: "text", text: Array(11).fill("b").join("\n") }] });
  });
  it("stop short labels from repeating long addresses", () => {
    const text = `[a]: ${"u".repeat(10_000)}\n\n${"[a] ".repeat(1000)}`;
    const document = parseMarkdown(text);
    expect(document.limited).toEqual(["references"]);
    expect(JSON.stringify(document).length).toBeLessThan(300_000);
    expect(JSON.stringify(document)).toContain("[a] [a]");
  });
});
