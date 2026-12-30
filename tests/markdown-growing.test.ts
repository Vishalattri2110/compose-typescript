// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { MarkdownBlock, MarkdownDocument, MarkdownItem } from "../src/markdown/index.ts";
import { DocumentReader } from "../src/markdown/parser/document-reader.ts";
import { textOf } from "../src/markdown/text-of.ts";
import { inPieces, makeAnswer } from "./markdown-answer.ts";
import { randomFrom, randomText } from "./markdown-random.ts";
import commonmark from "./markdown-spec/commonmark-0.31.2.json";

const readOnce = (text: string) => new DocumentReader().read(text);

describe("a text that grows", () => {
  it("is at every letter what it would be when read at once", () => {
    const random = randomFrom(3);
    // The definitions at the end change what "[foo]" and "[a]" were before.
    const others = Array.from({ length: 300 }, () => `${randomText(random)}\n\n${randomText(random)}\n\n[foo]: /late\n[a]: /b`);
    for (const text of [...commonmark.map(({ markdown }) => markdown), ...others]) {
      const reader = new DocumentReader();
      for (let end = 1; end <= text.length; end++) {
        const part = text.slice(0, end);
        if (JSON.stringify(reader.read(part)) !== JSON.stringify(readOnce(part))) expect(reader.read(part), JSON.stringify(part)).toEqual(readOnce(part));
      }
    }
  }, 120_000);

  it("keeps finished blocks as the same objects, so nothing around them runs again", () => {
    const reader = new DocumentReader();
    const text = makeAnswer(8000);
    let before: MarkdownBlock[] = [];
    let shown = "";
    for (const piece of inPieces(text, 20)) {
      const { children } = reader.read((shown += piece), true);
      const same = before.filter((block, i) => block === children[i]).length;
      expect(same).toBeGreaterThanOrEqual(before.length - 3);
      before = children;
    }
    expect(before.length).toBeGreaterThan(20);
    expect(reader.read(text)).toEqual(readOnce(text));
  });

  it("begins again when the text is another one", () => {
    const reader = new DocumentReader({ idPrefix: "x-" });
    reader.read("# a\n\n# a\n\nb\n\nc");
    expect(reader.read("# a\n\nother")).toEqual(new DocumentReader({ idPrefix: "x-" }).read("# a\n\nother"));
  });

  it("keeps what a limit has left out", () => {
    const reader = new DocumentReader({ maxCells: 4 });
    const table = "|a|b|\n|-|-|\n|c|d|\n|e|f|\n\n";
    let text = "";
    for (const piece of [table, "a\n\n", "b\n\n", "c\n\n", "d"]) reader.read((text += piece));
    expect(reader.read(text)).toEqual(new DocumentReader({ maxCells: 4 }).read(text));
    expect(reader.read(text).limited).toEqual(["cells"]);
  });
});

describe("a text that grows beyond the limit of nodes", () => {
  it("is at every letter what it would be when read at once", () => {
    const text = `${makeAnswer(1500)}\n\n[foo]\n\n[foo]: /late`;
    for (const maxNodes of [0, 1, 20, 75, 150]) {
      const reader = new DocumentReader({ maxNodes });
      for (let end = 1; end <= text.length; end++) expect(JSON.stringify(reader.read(text.slice(0, end)))).toBe(JSON.stringify(new DocumentReader({ maxNodes }).read(text.slice(0, end))));
    }
  });
});

/** All that is to be seen, in its order. */
const shownIn = (blocks: readonly (MarkdownBlock | MarkdownItem)[]): string => blocks.map((block) => {
  if (block.type === "quote" || block.type === "item") return shownIn(block.children);
  if (block.type === "list") return shownIn(block.items);
  if (block.type === "table") return [block.head, ...block.rows].map((row) => row.map(textOf).join("|")).join("\n");
  if (block.type === "divider") return "―";
  return "children" in block ? textOf(block.children) : block.text;
}).join("\n");
const kindsOf = ({ children }: MarkdownDocument) => children.map((block) => `${block.type}${"level" in block ? block.level : ""}`);

describe("unfinished marks", () => {
  it.each([1, 7, 20])("never show and go away again, in pieces of %i", (size) => {
    const text = makeAnswer(5000, size);
    const reader = new DocumentReader();
    let [arrived, seen, kinds] = ["", "", [] as string[]];
    for (const piece of inPieces(text, size)) {
      arrived += piece;
      const document = reader.read(arrived, true);
      const now = shownIn(document.children);
      // Empty cells at the end of a row are still coming.
      if (!now.startsWith(seen.replace(/[|\s]+$/, ""))) expect(now.slice(-60), arrived.slice(-60)).toBe(seen.slice(-60));
      expect(kindsOf(document).slice(0, kinds.length), arrived.slice(-60)).toEqual(kinds);
      [seen, kinds] = [now, kindsOf(document)];
    }
  });

  const read = (text: string) => new DocumentReader().read(text, true).children;
  const text = (value: string) => ({ type: "text", text: value });
  it.each([
    ["a **bo", [text("a "), { type: "strong", children: [text("bo")] }]], ["a **bold*", [text("a "), { type: "strong", children: [text("bold")] }]], ["a **", [text("a")]], ["a ***b", [text("a "), { type: "emphasis", children: [{ type: "strong", children: [text("b")] }] }]],
    ["a `co", [text("a "), { type: "codeSpan", text: "co" }]], ["see [the gui", [text("see the gui")]], ["see [the guide](https://exa", [text("see the guide")]], ["see [the guide](https://a.b \"ti", [text("see the guide")]], ["a ![pic](https://exa", [text("a")]],
    ["a list[0", [text("a list[0")]], ["note [1", [text("note")]], ["a <https://exa", [text("a")]], ["R&am", [text("R")]], ["a_b", [text("a_b")]], ["2 * 3", [text("2 * 3")]], ["2*3 is", [text("2*3 is")]],
  ])("%s", (source, children) => expect(read(source)).toEqual([{ type: "paragraph", children }]));

  it("wait at the start of a line, where they decide what the line is", () => {
    for (const line of ["-", "- ", "1", "1.", "==", "`", "``", "#", "##", "|", "- [", "- [ ]", "*"]) expect(read(`Some text:\n${line}`), line).toEqual([{ type: "paragraph", children: [text("Some text:")] }]);
    expect(read("Some text:\n- a").map(({ type }) => type)).toEqual(["paragraph", "list"]);
  });
  it("hold back the head of a table until it is one", () => {
    expect(read("a\n\n| b | c")).toHaveLength(1);
    expect(read("a\n\n| b | c |\n|--")).toHaveLength(1);
    expect(read("a\n\n| b | c |\n|--|--|\n").map(({ type }) => type)).toEqual(["paragraph", "table"]);
  });
  it("are all there once nothing follows", () => expect(new DocumentReader().read("a **bo [c](d").children).toEqual([{ type: "paragraph", children: [text("a **bo [c](d")] }]));
});
