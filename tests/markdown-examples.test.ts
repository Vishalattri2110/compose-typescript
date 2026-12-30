// @vitest-environment node
import { describe, expect, it } from "vitest";
import { allEntities, parseMarkdown } from "../src/markdown/index.ts";
import { markdownHtml } from "./markdown-html.ts";
import commonmark from "./markdown-spec/commonmark-0.31.2.json";
import gfm from "./markdown-spec/gfm-extensions-0.29.json";

/** Line ends next to tags of blocks look the same on a page. */
const same = (html: string) => html.replace(/\n(?=<\/?(?:p|li|ul|ol)\b)/g, "").trim();
const htmlOf = (markdown: string) => same(markdownHtml(parseMarkdown(markdown, { entities: allEntities })));

describe("the examples of CommonMark 0.31.2", () => {
  const strict = { entities: allEntities, linksAddresses: false };
  it("are all there", () => expect(commonmark).toHaveLength(652));
  it.each(commonmark)("$example $section", ({ markdown, html }) => expect(same(markdownHtml(parseMarkdown(markdown, strict)))).toBe(same(html)));

  /** GitHub's rules make links of addresses without "<" and ">", and CommonMark has none about them. */
  it("differ in four places when addresses become links", () => {
    const linked = commonmark.filter(({ markdown, html }) => htmlOf(markdown) !== same(html));
    expect(linked.map(({ markdown }) => markdown.trim())).toEqual(["<foo\\+@bar.example.com>", "< https://foo.bar >", "https://example.com", "foo@bar.example.com"]);
  });
  it("are the same without the rarer names of entities, but for those names", () => {
    const names = commonmark.filter(({ markdown, html }) => same(markdownHtml(parseMarkdown(markdown, { linksAddresses: false }))) !== same(html));
    expect(names.map(({ example }) => example)).toEqual([25]);
  });
});

describe("the examples of GitHub's extensions", () => {
  it("are all there", () => expect(gfm).toHaveLength(24));
  /** Some tags are taken out there, and others stay HTML. Here no HTML gets to the page at all. */
  const refused = gfm.filter(({ extension }) => extension === "tagfilter");
  it.each(gfm.filter((example) => !refused.includes(example)))("$example $extension", ({ markdown, html }) => expect(htmlOf(markdown)).toBe(same(html)));
  it("differ for HTML", () => {
    expect(refused).toHaveLength(1);
    expect(parseMarkdown("a <title> b").children).toEqual([{ type: "paragraph", children: [{ type: "text", text: "a " }, { type: "inlineHtml", text: "<title>" }, { type: "text", text: " b" }] }]);
  });
});
