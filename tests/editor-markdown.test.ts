import { describe, expect, it } from "vitest";
import { documentFromMarkdown, documentToMarkdown, type EditorBlock, type EditorDocument, type EditorInline } from "../src/editor/index.ts";
import { randomDocument } from "./editor-random.ts";

/** Every letter with its marks, and every block with what it says about itself. Spaces and what Markdown cannot say are left out. */
const factsOf = ({ children }: EditorDocument): string[] => {
  const line = (nodes: readonly EditorInline[]): string[] => nodes.flatMap((node) => (node.type === "lineBreak" ? [] : [...node.text].filter((letter) => /\S/.test(letter)).map((letter) =>
    `${letter} ${(node.marks ?? []).map((mark) => (mark.type === "link" ? `link ${mark.href.replaceAll(" ", "%20")} ${mark.title ?? ""}` : mark.type)).filter((mark) => mark !== "underline" && !/^link mailto:.*me@example\.com/.test(mark)).join()}`)));
  const block = (given: EditorBlock): string[] => {
    switch (given.type) {
      case "paragraph": { const own = line(given.children); return own.length ? ["paragraph", ...own] : []; }
      case "heading": return [`heading ${given.level}`, ...line(given.children)];
      case "quote": return ["quote", ...given.children.flatMap(block), "end"];
      case "list": {
        // Only a line of text can have a box, so a task needs one.
        const items = given.items.map((item) => ({ item, facts: item.children.flatMap(block) })).filter(({ facts }) => given.kind !== "task" || facts.length);
        return items.length ? [`${given.kind} ${given.start ?? ""}`, ...items.flatMap(({ item, facts }) => [`item ${item.isChecked ?? ""}`, ...facts.map((fact, i) => (given.kind === "task" && !i ? fact.replace(/^heading \d/, "paragraph") : fact))]), "end"] : [];
      }
      case "code": return [`code ${given.language ?? ""}`, given.text];
      case "divider": return ["divider"];
      case "picture": return [`picture ${given.src.replaceAll(" ", "%20")} ${given.contentDescription}`];
      case "table": return [`table ${given.align.join()}`, ...given.rows.flatMap((cells) => cells.flatMap((cell) => ["cell", ...line(cell)]))];
    }
  };
  return children.flatMap(block);
};

describe("a document as Markdown", () => {
  it("comes back with every letter, every mark, and every block, for 3,000 documents full of signs", () => {
    const wrong: string[] = [];
    for (let seed = 1; seed <= 3000; seed++) {
      const given = randomDocument(seed);
      const markdown = documentToMarkdown(given);
      const [before, after] = [factsOf(given), factsOf(documentFromMarkdown(markdown))];
      const at = before.findIndex((fact, i) => fact !== after[i]);
      if (at >= 0 || before.length !== after.length) wrong.push(`${seed} at ${at}: ${JSON.stringify(before.slice(Math.max(0, at - 3), at + 3))} became ${JSON.stringify(after.slice(Math.max(0, at - 3), at + 3))}\n${markdown}`);
    }
    // The shortest ones first.
    expect(`${wrong.length}\n${wrong.sort((a, b) => a.length - b.length).slice(0, 5).join("\n=====\n")}`).toBe("0\n");
  });

  it("reads like something that a person has written", () => {
    const markdown = "# Title\n\nSome **bold**, *italic*, ~~old~~, and `code` with [a link](https://example.com \"Title\").\\\nNext line.\n\n- one\n- two\n  1. inside\n\n* [x] done\n* [ ] open\n\n> A quote\n\n```ts\nconst a = 1;\n```\n\n___\n\n![A dog](/dog.png)\n\n| a | b |\n| --- | --: |\n| 1 | 2 |";
    expect(documentToMarkdown(documentFromMarkdown(markdown))).toBe(markdown);
  });

  it("loses what Markdown has no sign for, and never a letter", () => {
    const given: EditorDocument = { type: "document", version: 1, children: [
      { type: "paragraph", children: [{ type: "text", text: "under", marks: [{ type: "underline" }] }, { type: "text", text: "lined " }] }, { type: "paragraph", children: [] },
      { type: "picture", src: "/a.png", contentDescription: "", width: 10, height: 20 }, { type: "heading", level: 2, children: [{ type: "text", text: "two" }, { type: "lineBreak" }, { type: "text", text: "lines #" }] },
    ] };
    expect(documentToMarkdown(given)).toBe("underlined\n\n![](/a.png)\n\n## two lines \\#");
  });

  it("takes HTML in Markdown as text, divides a line at a picture, and checks every address", () => {
    const { children } = documentFromMarkdown("a <b onclick=x>b</b> ![dog](https://example.com/d.png) c [x](javascript:alert(1)) ![no](data:image/svg+xml,x)\n\n<script>x</script>");
    expect(children).toEqual([
      { type: "paragraph", children: [{ type: "text", text: "a <b onclick=x>b</b>" }] }, { type: "picture", src: "https://example.com/d.png", contentDescription: "dog" },
      { type: "paragraph", children: [{ type: "text", text: "c x" }] }, { type: "paragraph", children: [{ type: "text", text: "no" }] }, { type: "paragraph", children: [{ type: "text", text: "<script>x</script>" }] },
    ]);
  });
});
