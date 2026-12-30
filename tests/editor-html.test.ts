import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { documentFromHtml, documentToMarkdown, type EditorBlock, type ReadHtmlOptions } from "../src/editor/index.ts";

export const clipboard = (name: string): string => readFileSync(join(import.meta.dirname, "editor-clipboard", `${name}.html`), "utf8");
const markdown = (html: string, options?: ReadHtmlOptions): string => documentToMarkdown(documentFromHtml(html, options));
const blocks = (html: string): EditorBlock[] => documentFromHtml(html).children;

/** The test files are what these programs put on the clipboard, shortened. */
describe("what is copied elsewhere", () => {
  it("Word: headings, marks, lists that are paragraphs, tables, and pictures that nobody can reach", () => {
    expect(markdown(clipboard("word"))).toBe([
      "# Travel plan", "We leave on **Monday** and are *back* on Friday, see [the plan](https://example.com/plan?a=1&b=2).", "- Passports\n  - One for ~~each~~ child\n- Tickets", "1. First\n2. Second",
      "| City | Nights |\n| --- | --- |\n| Bergen | 3 |", "A harbor",
    ].join("\n\n"));
  });
  it("Google Docs: bold that is not bold, nested lists next to their item, and tasks", () => {
    expect(markdown(clipboard("google-docs"))).toBe([
      "## Meeting notes", "Everybody was **there** *on time*, see [the notes](https://example.com/notes).", "- Budget\n  - ~~Too high~~\n- Dates", "* [x] Book a room\n* [ ] Send the invitation", "[A chart](https://lh7-rt.googleusercontent.com/docsz/AD\\_4nXexample)".replace("\\_", "_"),
    ].join("\n\n"));
  });
  it("a website: its text without its buttons, scripts, and hidden parts", () => {
    expect(markdown(clipboard("website"))).toBe([
      "# How we bake", "Use **cold** water and `--slow`. See [our bread](https://example.com/bread) or this page.", "> Flour is patient.\n>\n> Bakers are not.", "3. Mix\n4. Wait\n   - an hour", "- [x] Oven on\n- [ ] Timer",
      "```js\nconst hours = 12;\nwait(hours);\n```", "___", "[Two loaves](https://example.com/bread.jpg)", "Fresh",
    ].join("\n\n"));
    expect(blocks(clipboard("website")).some(({ type }) => type === "picture")).toBe(false);
    expect(documentFromHtml(clipboard("website"), { remotePictures: true }).children).toContainEqual({ type: "picture", src: "https://example.com/bread.jpg", contentDescription: "Two loaves", width: 800, height: 600 });
  });
  it("a spreadsheet: a table without its empty rows", () => {
    expect(markdown(clipboard("spreadsheet"))).toBe("| Month | Bread | **Sum** |\n| --- | --- | --- |\n| May | 120 | **1,200** |\n| Both |  | 7 |");
  });
  it("a code editor: code with its lines and spaces", () => {
    expect(blocks(clipboard("code-editor"))).toEqual([{ type: "code", text: "export const twice = (n: number) => {\n  return n * 2;\n\n};" }]);
    expect(blocks("<div style=\"font-family: Menlo, monospace; white-space: pre;\"><div><span>twice</span></div></div>")).toEqual([{ type: "paragraph", children: [{ type: "text", text: "twice" }] }]);
  });
  it("a mail: lines of <div>, and empty lines between paragraphs", () => {
    expect(markdown("<div dir=ltr>Hello Ada,<div><br></div><div>it works.</div><div>Really.</div></div>")).toBe("Hello Ada,\n\nit works.\n\nReally.");
    expect(markdown("one<br>two<br><br>three<br>")).toBe("one\\\ntwo\n\nthree");
  });
  it("keeps the text of cells that reach over others, and of lists that are not whole", () => {
    expect(markdown("<table><tr><th rowspan=2>a</th><th>b</th></tr><tr><td>c</td></tr></table>")).toBe("| a | b |\n| --- | --- |\n|  | c |");
    expect(markdown("<li>one</li>")).toBe("- one");
    expect(markdown("<ul>loose<li>one</li></ul>")).toBe("- loose\n- one");
  });
});
