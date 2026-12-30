import { afterEach, describe, expect, it, vi } from "vitest";
import { flushSync, mutableStateOf, Element } from "../src/framework.ts";
import { BasicEditor, documentFromText, EditorState, readDocument, writeDocument, type EditorCommand } from "../src/editor/index.ts";
import { createUploadManager } from "../src/files/index.ts";
import { article, closePages, markdownOf, paste, settle, showEditor, textbox } from "./editor-page.ts";

afterEach(closePages);
const shown = async (markdown = "", options: Partial<Parameters<typeof BasicEditor>[0]> = {}) => {
  const state = new EditorState(article(markdown));
  const page = await showEditor(() => BasicEditor({ state, label: "Text", ...options }));
  return { state, page };
};

describe("EditorState", () => {
  it("holds a text without an editor on the page", () => {
    const state = new EditorState();
    expect([state.isEmpty, state.length, state.isReady, state.run("bold"), state.canRun("bold")]).toEqual([true, 0, false, false, false]);
    state.replace(article("**a**b 😀"));
    state.insert(documentFromText("more"));
    expect([markdownOf(state), state.length, state.isEmpty]).toEqual(["**a**b 😀\n\nmore", 8, false]);
  });
  it("checks a document that nobody has read", () => {
    const state = new EditorState({ type: "document", version: 1, children: [{ type: "picture", src: "javascript:alert(1)", contentDescription: "x" }, { type: "evil" }] } as never);
    expect(state.document.children).toEqual([{ type: "paragraph", children: [{ type: "text", text: "x" }] }]);
  });
  it("runs commands on the block with the cursor, and says what is on", async () => {
    const { state } = await shown("text");
    const does = (command: EditorCommand) => { const canRun = state.canRun(command); state.run(command); return [canRun, state.isActive(command), markdownOf(state)]; };
    expect(does("heading2")).toEqual([true, true, "## text"]);
    expect(does("heading2")).toEqual([true, false, "text"]);
    expect(does("quote")).toEqual([true, true, "> text"]);
    expect(does("quote")).toEqual([true, false, "text"]);
    expect(does("bulletList")).toEqual([true, true, "- text"]);
    expect(does("numberedList")).toEqual([true, true, "1. text"]);
    expect(does("taskList")).toEqual([true, true, "- [ ] text"]);
    expect(does("taskList")).toEqual([true, false, "text"]);
    expect(does("codeBlock")).toEqual([true, true, "```\ntext\n```"]);
    expect(state.canRun("bold")).toBe(false);
    expect(does("codeBlock")).toEqual([true, false, "text"]);
    expect(does("divider")).toEqual([true, false, "text\n\n___"]);
    expect([state.canRun("indent"), state.canRun("outdent"), state.canRun("picture"), state.canRun("table")]).toEqual([false, false, false, false]);
  });
  it("undoes each command as one step, and begins anew with open()", async () => {
    const { state } = await shown("a");
    state.run("heading1");
    state.run("bulletList");
    expect(state.canRun("undo")).toBe(true);
    state.run("undo");
    expect([markdownOf(state), state.canRun("redo")]).toEqual(["# a", true]);
    state.replace(article("# b"));
    state.run("undo");
    expect(markdownOf(state)).toBe("# a");
    state.open(article("c"));
    expect([markdownOf(state), state.canRun("undo")]).toEqual(["c", false]);
  });
  it("gives back the same objects for what did not change", async () => {
    const { state } = await shown("one\n\n- two\n\nthree");
    const before = state.document.children;
    state.run("heading1");
    const after = state.document.children;
    expect([after[0] === before[0], after[1] === before[1], after[2] === before[2]]).toEqual([false, true, true]);
  });
  it("lets only the button run again whose state has changed", async () => {
    const state = new EditorState(article("text"));
    const runs: Record<string, number> = {};
    const Button = (command: EditorCommand) => { runs[command] = (runs[command] ?? 0) + 1; Element("button", { text: state.isActive(command) ? "on" : "off" }); };
    await showEditor(() => { Button("heading1"); Button("quote"); Button("bulletList"); BasicEditor({ state, label: "Text" }); });
    const before = { ...runs };
    state.run("heading1");
    flushSync();
    expect(Object.keys(runs).filter((name) => runs[name] !== before[name])).toEqual(["heading1"]);
  });
  it("keeps the text, and what can be undone, while the editor is not on the page", async () => {
    const state = new EditorState(article("a"));
    const isShown = mutableStateOf(true);
    const page = await showEditor(() => { if (isShown.value) BasicEditor({ state, label: "Text" }); });
    state.run("heading1");
    isShown.value = false;
    await settle();
    expect([state.isReady, page.textContent, markdownOf(state)]).toEqual([false, "", "# a"]);
    state.replace(article("# changed meanwhile"));
    isShown.value = true;
    await settle();
    expect([state.isReady, textbox(page).textContent]).toEqual([true, "changed meanwhile"]);
    state.run("undo");
    state.run("undo");
    expect(markdownOf(state)).toBe("a");
  });
  it("cannot belong to two editors at once", async () => {
    const state = new EditorState();
    await expect(showEditor(() => { BasicEditor({ state, label: "One" }); BasicEditor({ state, label: "Two" }); })).rejects.toThrow("Two editors on the page have the same state");
  });
  it("links what is selected or the text it is given, and only to an address that is allowed", async () => {
    const { state } = await shown("");
    state.setLink("https://example.com", "here");
    expect([markdownOf(state), state.isActive("link"), state.link]).toEqual(["[here](https://example.com)", false, { href: "https://example.com", text: "here" }]);
    state.setLink("javascript:alert(1)", "bad");
    expect(markdownOf(state)).toBe("[here](https://example.com)");
    state.setLink("/other", "there");
    expect(markdownOf(state)).toBe("[there](/other)");
    state.setLink(null);
    expect(markdownOf(state)).toBe("there");
  });
  it("keeps a table that it cannot change, and everything else around it", async () => {
    const { state, page } = await shown("a\n\n| x | y |\n| --- | --: |\n| 1 | **2** |\n\nb");
    state.run("heading1");
    expect(markdownOf(state)).toBe("# a\n\n| x | y |\n| --- | --: |\n| 1 | **2** |\n\nb");
    expect(page.querySelectorAll("td")).toHaveLength(2);
  });
});

describe("pasting", () => {
  it("cleans HTML, and is one step to undo", async () => {
    const { state, page } = await shown("");
    paste(page, { "text/html": "<h1 onclick=x>Title</h1><p style='color:red'>a <b>b</b><img src=https://evil.test/x.png alt=pic><script>x</script></p>", "text/plain": "plain" });
    expect(markdownOf(state)).toBe("# Title\n\na **b**[pic](https://evil.test/x.png)");
    expect(page.querySelectorAll("img,script,[onclick]")).toHaveLength(0);
    state.run("undo");
    expect(state.isEmpty).toBe(true);
  });
  it("takes no look that is switched off, and turns a table into lines", async () => {
    const { state, page } = await shown("", { features: { heading: [2], table: false, bold: false } });
    paste(page, { "text/html": "<h1>Title</h1><table><tr><td><b>1</b></td><td>2</td></tr><tr><td>3</td><td>4</td></tr></table>" });
    expect(markdownOf(state)).toBe("## Title\n\n1 \\| 2\n\n3 \\| 4");
  });
  it("does nothing when the text is only for reading", async () => {
    const { state, page } = await shown("a", { readOnly: true });
    paste(page, { "text/plain": "b" });
    expect([markdownOf(state), state.run("heading1"), state.canRun("heading1")]).toEqual(["a", false, false]);
  });
});

describe("pictures", () => {
  const png = (name = "dog.png") => new File(["x"], name, { type: "image/png" });
  const setUp = async (upload: () => Promise<{ url: string }>, options = {}) => {
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:preview", revokeObjectURL: vi.fn() }));
    const uploads = createUploadManager<{ url: string }>({ upload, records: null, retries: 0 });
    return { uploads, ...await shown("a", { pictures: { uploads, address: ({ url }: { url: string }) => url, ...options } }) };
  };
  it("go through the queue of uploads, and into the document once they have an address", async () => {
    let finish = (_: { url: string }) => {};
    const { state, page, uploads } = await setUp(() => new Promise((resolve) => { finish = resolve; }));
    state.addPictures([png()]);
    await settle();
    expect([markdownOf(state), state.isUploading, uploads.uploads.length, page.querySelectorAll("[role=progressbar]").length]).toEqual(["a", true, 1, 1]);
    finish({ url: "/dog.png" });
    await settle();
    expect([markdownOf(state), state.isUploading]).toEqual(["a\n\n![](/dog.png)", false]);
    state.run("undo");
    expect(markdownOf(state)).toBe("a");
    state.run("redo");
    expect(markdownOf(state)).toBe("a\n\n![](/dog.png)");
  });
  it("are prepared before, and keep the size that came out of it", async () => {
    const prepare = vi.fn(async (file: File) => ({ file: new File(["small"], file.name, { type: file.type }), after: { width: 40, height: 30 } }));
    const { state, uploads } = await setUp(async () => ({ url: "/dog.png" }), { prepare });
    state.addPictures([png()]);
    await settle();
    expect([prepare.mock.calls.length, uploads.uploads[0].file.size]).toEqual([1, 5]);
    expect(state.document.children[1]).toEqual({ type: "picture", src: "/dog.png", contentDescription: "", width: 40, height: 30 });
  });
  it("say that they have failed, and can be sent again", async () => {
    let fails = true;
    const { state, page } = await setUp(async () => { if (fails) throw new Error("no"); return { url: "/dog.png" }; });
    state.addPictures([png()]);
    await settle();
    expect(page.querySelector("[data-state=failed]")!.textContent).toBe("The picture could not be sent.Try againRemove");
    fails = false;
    page.querySelector<HTMLElement>("[data-action=retry]")!.click();
    await settle();
    expect(markdownOf(state)).toBe("a\n\n![](/dog.png)");
  });
  it("cannot have an address that is not allowed, also not from the server", async () => {
    const { state, page } = await setUp(async () => ({ url: "javascript:alert(1)" }));
    state.addPictures([png(), new File(["x"], "x.svg", { type: "image/svg+xml" })]);
    await settle();
    expect([markdownOf(state), page.querySelectorAll("[data-state=failed]").length]).toEqual(["a", 1]);
  });
});

describe("the value of a field", () => {
  it("goes out as JSON and comes in without taking away what was typed since", async () => {
    const value = mutableStateOf("");
    const told: string[] = [];
    const page = await showEditor(() => BasicEditor({ label: "Text", value: value.value, onValueChange: (next) => { told.push(next); } }));
    paste(page, { "text/plain": "one" });
    paste(page, { "text/plain": " two" });
    // The app is slow, and gives back an older value first.
    value.value = told[0];
    await settle();
    expect(textbox(page).textContent).toBe("one two");
    value.value = told[1];
    await settle();
    value.value = told[0];
    await settle();
    expect(textbox(page).textContent).toBe("one");
    value.value = "plain text of an older field";
    await settle();
    expect(textbox(page).textContent).toBe("plain text of an older field");
    expect(readDocument(told[1]).document.children).toEqual([{ type: "paragraph", children: [{ type: "text", text: "one two" }] }]);
    expect(writeDocument(readDocument(told[1]).document)).toBe(told[1]);
  });
});
