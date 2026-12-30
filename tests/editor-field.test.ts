import { afterEach, describe, expect, it } from "vitest";
import { FormState, mutableStateOf, Rules } from "../src/framework.ts";
import { BasicEditor, documentFromField, documentToMarkdown, EditorRules, EditorState, writeDocument } from "../src/editor/index.ts";
import { addressFromInput } from "../src/editor/index.ts";
import { Editor as MaterialEditor } from "../src/material/editor/index.ts";
import { Editor, EditorContent } from "../src/ui/editor/index.ts";
import { article, closePages, settle, showEditor, textbox } from "./editor-page.ts";
import { exported } from "./markdown-page.ts";

afterEach(closePages);
const TEXT = "# Title\n\na **b** `c` [d](https://example.com)\\\ne\n\n- one\n\n  1. two\n\n* [x] done\n\n> q\n\n```ts\nx\n```\n\n___\n\n| a |\n| --- |\n| 1 |";
/** Only the elements and their text, in the order of the page. */
const outline = (box: Element): string[] => [...box.querySelectorAll("*")].filter((el) => !/^(SPAN|DIV|BR|IMG|TBODY)$/.test(el.tagName)).map((el) => `${el.tagName} ${el.className} ${el.textContent}`);

describe.each([["BasicEditor", BasicEditor], ["Compose UI", Editor], ["Compose Material", MaterialEditor]] as const)("%s", (_, AnyEditor) => {
  it("is on the page before the engine, with the same elements", async () => {
    const { html } = exported(() => AnyEditor({ state: new EditorState(article(TEXT)), label: "Text" }));
    const before = document.createElement("div");
    before.innerHTML = html;
    expect(before.querySelector("[role=textbox]")!.getAttribute("aria-busy")).toBe("true");
    const page = await showEditor(() => AnyEditor({ state: new EditorState(article(TEXT)), label: "Text" }), html);
    expect(textbox(page).classList.contains("ProseMirror")).toBe(true);
    expect(outline(textbox(page))).toEqual(outline(before.querySelector("[role=textbox]")!));
  });
  it("has a name, a message, and its states for screen readers", async () => {
    const error = mutableStateOf<string | null>(null);
    const page = await showEditor(() => AnyEditor({ label: "Text", value: "", onValueChange: () => {}, required: true, ...(AnyEditor !== BasicEditor && { error: error.value }) } as never));
    const box = textbox(page);
    const name = () => box.getAttribute("aria-label") ?? document.getElementById(box.getAttribute("aria-labelledby")!)!.textContent;
    expect([name()!.replace("\u2009*", ""), box.getAttribute("aria-multiline"), box.getAttribute("aria-required"), box.getAttribute("tabindex"), box.getAttribute("contenteditable")]).toEqual(["Text", "true", "true", "0", "true"]);
    if (AnyEditor === BasicEditor) return;
    error.value = "Say something.";
    await settle();
    expect([box.getAttribute("aria-invalid"), box.getAttribute("aria-describedby")!.split(" ").map((id) => document.getElementById(id)!.textContent).join(" ")]).toEqual(["true", expect.stringContaining("Say something.")]);
    expect(page.querySelector("[role=toolbar]")!.getAttribute("aria-label")).toBe("Formatting");
  });
});

describe("the toolbar", () => {
  const names = (page: HTMLElement) => [...page.querySelectorAll("[role=toolbar] button")].map((button) => button.getAttribute("aria-label"));
  it("has what the features have, in the order that is asked for", async () => {
    const page = await showEditor(() => {
      Editor({ label: "One", value: "", onValueChange: () => {}, toolbar: ["italic", "|", "bold", "quote", "picture", "|"], features: { quote: false } });
      Editor({ label: "Two", value: "", onValueChange: () => {}, toolbar: false });
      MaterialEditor({ label: "Three", value: "", onValueChange: () => {}, features: { heading: false, bulletList: false, numberedList: false, taskList: false, codeBlock: false, divider: false }, labels: { bold: "Fett" } });
    });
    expect(names(page)).toEqual(["Italic", "Bold", "Undo", "Redo", "Fett", "Italic", "Underline", "Strikethrough", "Code", "Link", "Quote"]);
  });
  it("tells which buttons are on and which can do nothing, without taking them out of the reach of the arrow keys", async () => {
    const state = new EditorState(article("# a"));
    const page = await showEditor(() => Editor({ state, label: "Text" }));
    const button = (name: string) => page.querySelector(`[aria-label="${name}"]`)!;
    expect([button("Undo").getAttribute("aria-disabled"), button("Undo").hasAttribute("disabled"), button("Bold").getAttribute("aria-pressed"), button("Text style: Heading 1").getAttribute("aria-haspopup")]).toEqual(["true", false, "false", "menu"]);
    (button("Quote") as HTMLElement).click();
    await settle();
    expect([button("Quote").getAttribute("aria-pressed"), button("Undo").getAttribute("aria-disabled")]).toEqual(["true", null]);
  });
});

describe("in a form", () => {
  it("is empty as \"\", counts its letters, and says when they are too many", async () => {
    const rules = [Rules.required("Say something."), EditorRules.length({ min: 2, max: 5 }, "2 to 5 letters.")];
    const form = new FormState({ initial: { body: "" }, rules: { body: rules }, scope: { launch: (block) => { void block(new AbortController().signal); return { cancel: () => {} }; } }, onSubmit: async () => {} });
    const page = await showEditor(() => Editor({ label: "Body", ...form.field("body"), maxLength: 5 }));
    expect(await form.validate()).toBe(false);
    await settle();
    expect(form.errors.body).toBe("Say something.");
    form.set("body", writeDocument(article("**1234**56")));
    await settle();
    expect([form.errors.body, textbox(page).textContent, page.textContent!.includes("6/5"), textbox(page).getAttribute("aria-invalid")]).toEqual(["2 to 5 letters.", "123456", true, "true"]);
    form.set("body", writeDocument(article("- 123")));
    await settle();
    expect([form.isValid, page.textContent!.includes("3/5")]).toEqual([true, true]);
    form.reset();
    await settle();
    expect(textbox(page).textContent).toBe("");
  });
  // tests/editor-build.test.ts looks at the plain field for browsers without scripts, which only a server makes.
  it("sends its JSON", () => {
    const { html } = exported(() => Editor({ label: "Body", name: "body", value: writeDocument(article("# a <b>")), onValueChange: () => {} }));
    expect(html).toMatch(/<input type="hidden" name="body" value="\{&quot;type&quot;:&quot;document&quot;/);
    // The last one with a name counts.
    expect(html.indexOf("<noscript>")).toBeGreaterThan(html.indexOf('type="hidden"'));
    expect(exported(() => Editor({ label: "Body", name: "body", value: "", onValueChange: () => {}, enabled: false })).html).not.toContain('name="body"');
  });
  it("gives a server one way to read both", () => {
    const written = writeDocument(article("**a** <script>"));
    expect(documentToMarkdown(documentFromField(written))).toBe("**a** \\<script\\>");
    expect(documentToMarkdown(documentFromField("**a** [x](javascript:alert(1))\n\n- b"))).toBe("**a** x\n\n- b");
    expect(documentFromField(" ").children).toEqual([]);
    expect(documentFromField('{"type":"document","version":1,"children":[{"type":"picture","src":"data:x"}]}').children).toEqual([]);
  });
});

it("a saved text is shown with the elements of Markdown, and checked once more", () => {
  const { html } = exported(() => EditorContent({ type: "document", version: 1, children: [
    { type: "heading", level: 1, children: [{ type: "text", text: "Title" }] }, { type: "paragraph", children: [{ type: "text", text: "<img src=x>", marks: [{ type: "link", href: "javascript:alert(1)" }] }] }, { type: "picture", src: "data:image/svg+xml,x", contentDescription: "gone" },
  ] }, { headingLevel: 2, idPrefix: "x-" }));
  expect(html).toMatch(/<h2[^>]*id="x-title"/);
  expect(html).toContain("&lt;img src=x&gt;");
  expect(html).toContain("gone");
  expect(html).not.toMatch(/javascript:|data:|<img|<a /);
});

it("an address is what people mean by it, and none that is not allowed", () => {
  const given = ["example.com", "example.com/a?b#c", "https://example.com", "me@example.com", "mailto:me@example.com", "/about", "#top", "javascript:alert(1)", "java script", "word", "", "localhost:3000", "data:text/html,x"];
  expect(given.map((input) => addressFromInput(input))).toEqual(["https://example.com", "https://example.com/a?b#c", "https://example.com", "mailto:me@example.com", "mailto:me@example.com", "/about", "#top", null, null, null, null, null, null]);
});
