// @vitest-environment node
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
// @ts-expect-error plain JS module
import { migrate, migrateText } from "../cli/migrate.js";
// @ts-expect-error plain JS module
import { readCode } from "../cli/read-code.js";

interface Result { code: string; changes: string[]; notes: { line: number; text: string }[] }
const run = (code: string, name = "a.ts") => migrateText(name, code) as Result;
/** The code after the imports. Everything has to stay as it is the second time. */
const body = (imports: string, code: string): string => {
  const { code: result } = run(`${imports}\n${code}`);
  expect(run(result)).toMatchObject({ code: result, changes: [] });
  return result.slice(result.indexOf("\n") + 1);
};
const APP = 'import { AnimatedVisibility, AnimatedContent, BasicCombobox, Rules, createApp, rememberDelayedVisible } from "compose-typescript";';
const UI = 'import { AlertDialog, ChipGroup, Dialog, Slider } from "compose-typescript/ui";';
const linesOf = ({ notes }: Result) => notes.map(({ line }) => line);

describe("reading code without a parser", () => {
  const texts = (code: string): string[] => (readCode(code) as { tokens: { text: string }[] }).tokens.map(({ text }) => text);
  it("knows a regular expression from a division", () => {
    expect(texts("a / b / c")).toEqual(["a", "/", "b", "/", "c"]);
    expect(texts("return /[/\"]{/g.test(x)")[1]).toBe("/[/\"]{/g");
    expect(texts("(a) / 2 / 1")).toHaveLength(7);
    expect(texts("`${/'(/.exec(a)}`")[1]).toBe("/'(/");
  });
  it("goes into templates, also one in another, and leaves comments out", () => {
    expect(texts("`a ${b(`c ${d} }`)} e`; // f {")).toEqual(["`a ${", "b", "(", "`c ${", "d", "} }`", ")", "} e`", ";"]);
  });
  it("says when brackets do not fit together", () => {
    expect([readCode("a(b, { c })").isWhole, readCode("a(b, { c )").isWhole, readCode("`${a").isWhole]).toEqual([true, false, false]);
  });
});

describe("names that are imported", () => {
  it("renames them in the import and in the file, and nothing that only looks the same", () => {
    expect(run([
      'import { type TableSort, remember } from "compose-typescript";', "const sort = (by: TableSort | null): Map<string, TableSort> => new Map();",
      'const a = "TableSort"; // TableSort', "const b = `TableSort ${(c as TableSort).column}`;", "const d = { TableSort: 1 }; d.TableSort;",
      "interface Own { TableSort: string }",
    ].join("\n")).code).toBe([
      'import { type SortOrder, remember } from "compose-typescript";', "const sort = (by: SortOrder | null): Map<string, SortOrder> => new Map();",
      'const a = "TableSort"; // TableSort', "const b = `TableSort ${(c as SortOrder).column}`;", "const d = { TableSort: 1 }; d.TableSort;",
      "interface Own { TableSort: string }",
    ].join("\n"));
  });
  it("only changes the import when the file has another name for it, or something of its own", () => {
    expect(run('import { TableSort as Sort } from "compose-typescript";\nlet a: Sort;').code).toBe('import { SortOrder as Sort } from "compose-typescript";\nlet a: Sort;');
    expect(run('import type { RepeatMode } from "compose-typescript/audio";\nlet a: RepeatMode, PlaylistRepeat = 1;').code)
      .toBe('import type { PlaylistRepeat as RepeatMode } from "compose-typescript/audio";\nlet a: RepeatMode, PlaylistRepeat = 1;');
    expect(run('import type { TableSort } from "compose-typescript";\n{ type TableSort = 1; let a: TableSort; }').code)
      .toBe('import type { SortOrder as TableSort } from "compose-typescript";\n{ type TableSort = 1; let a: TableSort; }');
  });
  it("keeps one name when both are there", () => {
    expect(run('import type { ItemKey, LazyItemKey, State } from "compose-typescript";\nlet a: LazyItemKey, b: ItemKey;').code)
      .toBe('import type { ItemKey, State } from "compose-typescript";\nlet a: ItemKey, b: ItemKey;');
  });
  it("keeps what others import from this file", () => {
    expect(run('export type { TableSort } from "compose-typescript";').code).toBe('export type { SortOrder as TableSort } from "compose-typescript";');
    expect(run('import type { TableSort } from "compose-typescript";\nexport type { TableSort };').code)
      .toBe('import type { SortOrder } from "compose-typescript";\nexport type { SortOrder as TableSort };');
  });
  it("follows `* as` and types that take a name from the whole", () => {
    expect(run('import * as image from "compose-typescript/image";\nlet a: image.Orientation;\nlet b: import("compose-typescript/passkeys").PasskeyProblem;').code)
      .toBe('import * as image from "compose-typescript/image";\nlet a: image.ExifOrientation;\nlet b: import("compose-typescript/passkeys").PasskeyErrorKind;');
    expect(run('import type { Orientation } from "compose-typescript";').changes).toEqual([]);
  });
});

describe("a name whose new one is not quite the same", () => {
  const files = { "a.ts": 'import { Column, Divider } from "compose-typescript";\nColumn(() => {\n  Divider();\n  AnimatedVisibility(a, () => Divider(), { b });\n});' };
  it("is renamed, with a note for every place, before and after", async () => {
    const dir = await mkdtemp(join(tmpdir(), "compose-typescript-"));
    await writeFile(join(dir, "a.ts"), files["a.ts"]);
    const start = (write: boolean) => migrate(dir, { write }) as Promise<{ changed: object[]; notes: { line: number; text: string }[] }>;
    expect((await start(false)).notes.map(({ line }) => line)).toEqual([3, 4]);
    const { notes } = await start(true);
    expect(notes.map(({ line }) => line)).toEqual([4, 5]);
    expect(notes[0].text).toContain("0.5em");
    expect(await readFile(join(dir, "a.ts"), "utf8")).toBe('import { Column } from "compose-typescript";\nimport { HorizontalDivider } from "compose-typescript/ui";\nColumn(() => {\n  HorizontalDivider();\n  AnimatedVisibility(a, () => HorizontalDivider(), { b });\n});');
    expect(await start(true)).toEqual({ changed: [], notes: [] });
    await rm(dir, { recursive: true });
  });
  it("is told also where the file has another name for it, and the one of Compose Material stays", () => {
    const alias = run('import { Divider as Line, Text } from "compose-typescript/ui";\nLine();\nexport { Line };');
    expect([alias.code, linesOf(alias)]).toEqual(['import { HorizontalDivider as Line, Text } from "compose-typescript/ui";\nLine();\nexport { Line };', [2, 3]]);
    expect(run('import { Divider } from "compose-typescript/material";\nDivider();')).toMatchObject({ changes: [], notes: [] });
  });
});

describe("options", () => {
  it("renames them in every way of writing them", () => {
    expect(body(UI, [
      "AlertDialog({", "  open, // pending: true", "  /* pending */ pending,", '  "closeOnBack": true,', "  onConfirm: () => save({ pending: 1, closeOnBack }),", "});",
    ].join("\n"))).toBe([
      "AlertDialog({", "  open, // pending: true", "  /* pending */ loading: pending,", '  "dismissOnBack": true,', "  onConfirm: () => save({ pending: 1, closeOnBack }),", "});",
    ].join("\n"));
  });
  it("leaves texts, regular expressions, and calls of others alone", () => {
    const code = [
      'Text("Dialog({ closeOnBack: true })");', "const a = /Dialog\\({ closeOnBack: \"/;", "const b = `Dialog({ closeOnBack: true })`;", "own.Dialog({ closeOnBack: true });",
      "<b>Don't Dialog</b>;", "Card({ closeOnBack: true });",
    ].join("\n");
    expect(body(UI, code)).toBe(code);
  });
  it("finds calls in calls, templates, and with types", () => {
    expect(body(`${APP}`, 'log(`${BasicCombobox<City, Map<string, A>>({ optionText: (c) => c.name, optionKey: (c) => a < b, options: x > y })}`);'))
      .toBe('log(`${BasicCombobox<City, Map<string, A>>({ optionLabel: (c) => c.name, optionId: (c) => a < b, options: x > y })}`);');
    expect(body(APP, "Rules.async<string>(async (v) => null, { delay: 3 }); Rules.required({ delay: 3 });")).toBe("Rules.async<string>(async (v) => null, { delayMillis: 3 }); Rules.required({ delay: 3 });");
    expect(body(UI, "Dialog({ open, closeOnBack: true }, () => { Dialog({ closeOnBack: false }, () => {}); });")).toBe("Dialog({ open, dismissOnBack: true }, () => { Dialog({ dismissOnBack: false }, () => {}); });");
  });
  it("knows another name, and `* as`", () => {
    expect(body('import { Dialog as Box } from "compose-typescript/ui";', "Box({ closeOnBack: true });")).toBe("Box({ dismissOnBack: true });");
    expect(body('import * as ui from "compose-typescript/ui";', "ui.Dialog({ closeOnBack: true });")).toBe("ui.Dialog({ dismissOnBack: true });");
  });
  it("tells design systems apart", () => {
    const code = 'Slider({ valueText: "4" }); MenuItem({ hint: "F2", parts: { hint: m } });';
    expect(body('import { MenuItem, Slider } from "compose-typescript/material";', code)).toBe('Slider({ valueText: "4" }); MenuItem({ shortcut: "F2", parts: { shortcut: m } });');
  });
  it("changes values, and the quotes stay", () => {
    expect(body(APP, "createApp({ rendering: 'app', pages });")).toBe("createApp({ rendering: 'browser', pages });");
    expect(body(APP, 'createApp({ rendering: "server" });')).toBe('createApp({ rendering: "server" });');
  });
  it("makes a function of a text, but not of what may be one", () => {
    expect(body(UI, "Slider({ valueText: `${a} %` }); Slider({ valueText: format(a) }); Slider({ valueText: (v) => `${v}` });"))
      .toBe("Slider({ valueText: () => `${a} %` }); Slider({ valueText: () => format(a) }); Slider({ valueText: (v) => `${v}` });");
    const left = run(`${UI}\nSlider({ valueText: text });\nSlider({ valueText: a ? "x" : undefined });\nconst words = (v: number) => "";\nSlider({ valueText: words });`);
    expect(left.changes).toEqual([]);
    expect(linesOf(left)).toEqual([2, 3]);
  });
  it("changes nothing where the file has something of its own with that name, and says so", () => {
    const own = run(`${UI}\nconst Page = (Dialog: Own) => {\n  Dialog({ closeOnBack: true });\n};`);
    expect(own.changes).toEqual([]);
    expect(own.notes).toEqual([{ line: 3, text: expect.stringContaining("something of your own") }]);
  });
});

describe("plain values", () => {
  it("takes .value away right behind the call, and lists the other places", () => {
    expect(body(APP, "if (rememberDelayedVisible(a.value, { delayMillis: f(1) }).value) a.value = 1;")).toBe("if (rememberDelayedVisible(a.value, { delayMillis: f(1) })) a.value = 1;");
    expect(linesOf(run('import { rememberToday } from "compose-typescript/date";\nconst today = rememberToday();\nText(today.value);\nother.today.value;'))).toEqual([3]);
  });
  it("lists members of objects that move through the app", () => {
    const { notes } = run([
      'import { SnackbarHostState, LocalRouter } from "compose-typescript";', "class Model { readonly messages = new SnackbarHostState(); }", "vm.messages.visible.value;", "vm.sheet.visible.value;",
      "LocalRouter.current.isNavigating.value;",
    ].join("\n"));
    expect(notes.map(({ line }) => line)).toEqual([3, 5]);
  });
});

describe("the order of arguments", () => {
  it("puts the options before the content, over many lines too", () => {
    expect(body(APP, "AnimatedVisibility(isOpen, () => {\n  Text(\"a, b\");\n}, { enter: fadeIn() });")).toBe("AnimatedVisibility(isOpen, { enter: fadeIn() }, () => {\n  Text(\"a, b\");\n});");
    expect(body(APP, "AnimatedContent(\n  page,\n  (p) => Show(p),\n  {\n    label: \"x\",\n  },\n);")).toBe("AnimatedContent(\n  page,\n  {\n    label: \"x\",\n  },\n  (p) => Show(p),\n);");
  });
  it("takes comments along, and never puts code behind one", () => {
    expect(body(APP, "AnimatedVisibility(a,\n  () => b, // what\n  { label }, // how\n);")).toBe("AnimatedVisibility(a,\n  { label }, // how\n  () => b, // what\n);");
    expect(body(APP, "AnimatedVisibility(a, /* what */ () => b, /* how */ { label });")).toBe("AnimatedVisibility(a, /* how */ { label }, /* what */ () => b);");
    expect(body(APP, "AnimatedVisibility(a, () => b, { label } // how\n);")).toBe("AnimatedVisibility(a, { label }, () => b // how\n);");
  });
  it("starts with the innermost call, and renames inside of what moves", () => {
    expect(body(`${APP} ${UI}`, "AnimatedVisibility(a < b, () => { AnimatedVisibility(c, () => Dialog({ closeOnBack }), { x }); }, { y });"))
      .toBe("AnimatedVisibility(a < b, { y }, () => { AnimatedVisibility(c, { x }, () => Dialog({ dismissOnBack: closeOnBack })); });");
  });
  it("swaps the first two where there is no value", () => {
    expect(body('import { StepContent } from "compose-typescript/material";', "StepContent(() => a, { modifier }); StepContent(() => a);")).toBe("StepContent({ modifier }, () => a); StepContent(() => a);");
  });
  it("lists what nobody can tell without a compiler", () => {
    const result = run(`${APP}\nAnimatedVisibility(a, content, options);\nshow(AnimatedVisibility);\nAnimatedVisibility(a, content);`);
    expect([result.changes, linesOf(result)]).toEqual([[], [2, 3]]);
    expect(run(`${APP}\nAnimatedVisibility(a, () => {`)).toMatchObject({ changes: [], notes: [{ line: 1, text: expect.stringContaining("could not be read") }] });
  });
});

describe("a project", () => {
  let dir = "";
  afterEach(() => rm(dir, { recursive: true, force: true }));
  const project = async (files: Record<string, string>) => {
    dir = await mkdtemp(join(tmpdir(), "compose-typescript-"));
    await mkdir(join(dir, "src"));
    for (const [name, text] of Object.entries(files)) await writeFile(join(dir, "src", name), text);
    return async (write = true) => (await migrate(dir, { write })) as { changed: { file: string }[]; notes: { file: string; line: number; text: string }[] };
  };

  it("lists options from elsewhere only when the project has the old name somewhere", async () => {
    const start = await project({ "a.ts": `${UI}\nexport const Mine = (p: Own) => Dialog({ ...p, open: true });`, "b.ts": 'import { Mine } from "./a.ts";\nMine({ title: "x" });' });
    expect((await start()).notes).toEqual([]);
    await writeFile(join(dir, "src/b.ts"), 'import { Mine } from "./a.ts";\n\nMine({ closeOnBack: true });');
    const { notes } = await start();
    expect(notes.map(({ file, line }) => `${file.slice(-4)}:${line}`)).toEqual(["a.ts:2", "b.ts:3"]);
    for (const { text } of notes) expect(text).toContain("closeOnBack is dismissOnBack now");
  });

  it("goes from 0.1 to 1.0 in one step, and then has nothing to do", async () => {
    const start = await project({ "a.ts": 'import { AnimatedVisibility, Dialog, type TableSort } from "compose-typescript";\nDialog({ closeOnBack: true }, () => AnimatedVisibility(a, () => {}, { b }));\nlet s: TableSort;\n' });
    const before = await readFile(join(dir, "src/a.ts"), "utf8");
    expect((await start(false)).changed).toHaveLength(1);
    expect(await readFile(join(dir, "src/a.ts"), "utf8")).toBe(before);
    await start();
    expect(await readFile(join(dir, "src/a.ts"), "utf8")).toBe([
      'import { AnimatedVisibility, type SortOrder } from "compose-typescript";', 'import { Dialog } from "compose-typescript/ui";',
      "Dialog({ dismissOnBack: true }, () => AnimatedVisibility(a, { b }, () => {}));", "let s: SortOrder;", "",
    ].join("\n"));
    expect(await start()).toEqual({ changed: [], notes: [] });
  });

  it("gives the lines of the files as they are afterwards", async () => {
    const start = await project({ "a.ts": 'import { Column, Slider } from "compose-typescript";\nSlider({ valueText });' });
    expect((await start(false)).notes.map(({ line }) => line)).toEqual([2]);
    expect((await start()).notes.map(({ line }) => line)).toEqual([3]);
  });
});
