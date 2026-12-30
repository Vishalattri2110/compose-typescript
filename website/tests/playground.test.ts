import { closeBrackets, CompletionContext } from "@codemirror/autocomplete";
import { typescriptLanguage } from "@codemirror/lang-javascript";
import { ensureSyntaxTree, syntaxTree } from "@codemirror/language";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { standsAlone } from "../shared/content/stands-alone.ts";
import { MAX_CODE, readCode, writeCode } from "../shared/playground/code-in-link.ts";
import { readDraft, saveDraft } from "../shared/playground/draft.ts";
import { addImport } from "../shared/playground/editor/add-import.ts";
import { completeNames } from "../shared/playground/editor/completion.ts";
import type { Names } from "../shared/playground/editor/names.ts";
import { MAX_ENTRIES, MAX_TEXT, readMessage } from "../shared/playground/messages.ts";

describe("a program in a link", () => {
  const CODE = 'const Größe = () => Text("🏔 → é");\n'.repeat(20);
  test("comes out as it went in, and is shorter on the way", async () => {
    const hash = await writeCode(CODE);
    expect(hash).toMatch(/^#code=1[\w-]+$/);
    expect(hash.length).toBeLessThan(CODE.length / 4);
    expect(await readCode(hash)).toEqual({ code: CODE });
  });
  test("a browser that cannot pack writes it plainly", async () => {
    const original = globalThis.CompressionStream;
    Reflect.deleteProperty(globalThis, "CompressionStream");
    try {
      const hash = await writeCode(CODE);
      expect(hash).toMatch(/^#code=0/);
      expect(await readCode(hash)).toEqual({ code: CODE });
    } finally {
      globalThis.CompressionStream = original;
    }
  });
  test("a heading is no program", async () => expect(await readCode("#examples")).toBeNull());
  test("a broken one says so", async () => {
    const hash = await writeCode(CODE);
    for (const broken of ["#code=", "#code=1", "#code=1%%%", "#code=9abc", "#code=0_w", hash.slice(0, -20)]) expect((await readCode(broken))?.problem, broken).toMatch(/broken/);
  });
  test("a small link that unpacks to something huge is stopped on the way", async () => {
    const bomb = await writeCode("a".repeat(20_000_000));
    expect(bomb.length).toBeLessThan(MAX_CODE);
    const start = performance.now();
    expect((await readCode(bomb))?.problem).toMatch(/too long/);
    expect(performance.now() - start).toBeLessThan(500);
    expect((await readCode(`#code=0${"a".repeat(MAX_CODE * 5)}`))?.problem).toMatch(/too long/);
  });
});

describe("messages of the frame", () => {
  test("only known ones, and only what is known in them", () => {
    for (const nothing of [null, undefined, "ready", 5, [], {}, { kind: "colors" }, { kind: "logs" }, { kind: "logs", entries: "x" }]) expect(readMessage(nothing)).toBeNull();
    expect(readMessage({ kind: "ready", html: "<b>" })).toEqual({ kind: "ready" });
    expect(readMessage({ kind: "error", message: { toString: "x" }, line: "3", column: -1 })).toEqual({ kind: "error", message: "Something went wrong.", line: undefined, column: undefined });
    expect(readMessage({ kind: "logs", entries: [null, { level: "__proto__", text: 4, line: 2 }] })).toEqual({ kind: "logs", entries: [{ level: "log", text: "", line: 2, column: undefined }] });
  });
  test("have an end", () => {
    const message = readMessage({ kind: "logs", entries: Array.from({ length: 5000 }, () => ({ level: "log", text: "x".repeat(100_000) })) });
    expect(message).toMatchObject({ entries: { length: MAX_ENTRIES } });
    expect((message as { entries: { text: string }[] }).entries[0].text).toHaveLength(MAX_TEXT);
  });
});

describe("a draft", () => {
  beforeEach(() => sessionStorage.clear());
  test("belongs to the address that it was written at", () => {
    saveDraft({ code: "a", address: "#code=1x", isForeign: true });
    expect(readDraft("#code=1x")).toEqual({ code: "a", address: "#code=1x", isForeign: true });
    expect(readDraft("")).toBeNull();
  });
  test("that somebody else wrote there does no harm", () => {
    for (const text of ["{", "5", "null", '{"code":5,"address":""}']) {
      sessionStorage.setItem("compose-typescript-playground", text);
      expect(readDraft("")).toBeNull();
    }
  });
});

test("examples run alone when they only need the framework", () => {
  expect(standsAlone('import { Row } from "compose-typescript";\nimport { Text } from "compose-typescript/ui";\nexport default App;')).toBe(true);
  for (const more of ['import a from "./labels.ts";', 'import x from "compose-typescript-other";', 'import("other")', 'fetch("/a")', 'publicUrl("/a.png")', "import.meta.env"]) {
    expect(standsAlone(`import { Row } from "compose-typescript";\n${more}\nexport default App;`), more).toBe(false);
  }
  expect(standsAlone('import { Row } from "compose-typescript";')).toBe(false);
});

describe("adding an import", () => {
  const add = (code: string, name: string, from: string) => {
    const added = addImport(code, name, from);
    return added ? code.slice(0, added.from) + added.insert + code.slice(added.from) : code;
  };
  test.each([
    ["", 'import { Row } from "a";\n'],
    ["const a = 1;", 'import { Row } from "a";\n\nconst a = 1;'],
    ['import { Column } from "a";', 'import { Column, Row } from "a";'],
    ['import {\n  Column,\n  Box,\n} from "a";', 'import {\n  Column,\n  Box,\n  Row,\n} from "a";'],
    ['import { Text } from "b";\nText();', 'import { Text } from "b";\nimport { Row } from "a";\nText();'],
    ['import { Row } from "b";', 'import { Row } from "b";'],
    ['import { type Row, x as y } from "a";', 'import { type Row, x as y } from "a";'],
  ])("%j", (code, result) => expect(add(code, "Row", "a")).toBe(result));
});

describe("completion", () => {
  const names: Names = {
    composables: [["Button", "compose-typescript/ui", '{ $ }, () => {\n\t$\n}', "A button."], ["Button", "compose-typescript/material", "{ $ }", ""], ["Column", "compose-typescript", "() => {\n\t$\n}", ""], ["remember", "compose-typescript", null, ""]],
    modifiers: [["padding", "(v: Size)", "Space inside."], ["id", "(v: string)", ""]],
    modules: { "compose-typescript": ["Column", "Modifier", "mutableStateOf", "remember"], "compose-typescript/ui": ["Button", "Colors"], "compose-typescript/material": ["Button", "Colors"], "compose-typescript/runtime": ["$c"] },
    members: { "compose-typescript/ui": { Colors: ["primary"] }, "compose-typescript/material": { Colors: ["info"] } },
  };
  /** "|" is where somebody types. */
  const complete = (text: string, explicit = false) => {
    const at = text.indexOf("|");
    const state = EditorState.create({ doc: text.replace("|", ""), extensions: [typescriptLanguage] });
    ensureSyntaxTree(state, state.doc.length, 5000);
    return { state, result: completeNames(names)(new CompletionContext(state, at, explicit)) };
  };
  const labels = (text: string) => complete(text).result?.options.map(({ label }) => label);

  test("offers names of the framework, and nothing in a text or a comment", () => {
    expect(labels("But|")).toEqual(expect.arrayContaining(["Button", "Column", "mutableStateOf"]));
    expect(labels("But|")).not.toContain("$c");
    for (const text of ['"But|"', "// But|", "`But|`", "a.But|", "|"]) expect(labels(text), text).toBeUndefined();
  });
  test("reads on by itself when the editor had no time to read the text", () => {
    // The editor gives up after 20 ms, which are over at once here.
    let now = 0;
    const clock = vi.spyOn(Date, "now").mockImplementation(() => (now += 1000));
    const text = `${"const a = [1, 2, 3].map((x) => x + 1);\n".repeat(20)}Modifier.hover((m) => m.`;
    const state = EditorState.create({ doc: text, extensions: [typescriptLanguage] });
    clock.mockRestore();
    expect(syntaxTree(state).length).toBeLessThan(text.length);
    expect(completeNames(names)(new CompletionContext(state, text.length, false))?.options.map(({ label }) => label)).toEqual(["padding", "id"]);
  });
  test("offers what is behind a dot", () => {
    for (const text of ["Modifier.|", "Modifier.padding(8).pa|", "Modifier.hover((m) => m.|)"]) expect(labels(text), text).toEqual(["padding", "id"]);
    expect(labels('import { Colors } from "compose-typescript/material";\nColors.|')).toEqual(["info"]);
    expect(labels("Colors.|")).toEqual(["primary"]);
  });
  test("a name that is imported is only offered from there", () => {
    const all = complete('import { Button } from "compose-typescript/material";\nBut|').result!.options.filter(({ label }) => label === "Button");
    expect(all.map(({ detail }) => detail)).toEqual(["material"]);
    expect(complete("But|").result!.options.filter(({ label }) => label === "Button")).toHaveLength(2);
  });
  test.each([
    ["the call with its arguments, and the import", "But|", "Button", 'import { Button } from "compose-typescript/ui";\n\nButton({  }, () => {\n  \n})'],
    ["only the name when the arguments are there", "But|(a)", "Button", 'import { Button } from "compose-typescript/ui";\n\nButton(a)'],
    ["a method, and the import of what is before the dot", "a(Modifier.pa|)", "padding", 'import { Modifier } from "compose-typescript";\n\na(Modifier.padding())'],
    ["a color, and its import", "a(Colors.pri|)", "primary", 'import { Colors } from "compose-typescript/ui";\n\na(Colors.primary)'],
    ["nothing more for `m`", "(m) => m.pa|", "padding", "(m) => m.padding()"],
  ])("writes %s", (_what, text, name, written) => {
    const { state, result } = complete(text);
    const view = new EditorView({ state: EditorState.create({ doc: state.doc, selection: { anchor: text.indexOf("|") }, extensions: [typescriptLanguage, closeBrackets()] }) });
    const option = result!.options.find(({ label, detail }) => label === name && detail !== "material")!;
    (option.apply as (view: EditorView, option: object, from: number, to: number) => void)(view, option, result!.from, text.indexOf("|"));
    expect(view.state.doc.toString()).toBe(written);
    view.destroy();
  });
});
