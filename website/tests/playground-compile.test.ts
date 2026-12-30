// @vitest-environment node
import { readFileSync } from "node:fs";
import { transformWithOxc } from "vite";
import { describe, expect, test } from "vitest";
import { parse } from "@babel/parser";
import { listFiles } from "../plugins/docs.ts";
import { ROOT } from "../plugins/sites.ts";
import { compile } from "../shared/playground/compile/compile.ts";
import { stripTypes } from "../shared/playground/compile/strip-types.ts";
import type { SyntaxNode } from "../shared/playground/compile/syntax.ts";

const MODULES = {
  "compose-typescript": ["Column", "Modifier", "mutableStateOf", "remember"], "compose-typescript/ui": ["Button", "Text"],
  "compose-typescript/material": ["Button", "Typography"], "compose-typescript/runtime": ["$c", "$m", "$r"],
};
const App = "export default () => {};";
const built = (source: string): string => {
  const { program, problems } = compile(source, MODULES);
  expect(problems).toBeUndefined();
  return program!.code;
};
const problemOf = (source: string) => compile(source, MODULES).problems?.[0];

const parseTypes = (source: string) => parse(source, { sourceType: "module", attachComment: false, plugins: ["typescript", "estree"] }).program as unknown as SyntaxNode;
const strip = (source: string) => stripTypes(source, parseTypes(source)).code;
const withoutGuards = (code: string) => code.replaceAll("$guard();", "").replaceAll("($guard(),", "(");
const PLACES = new Set(["start", "end", "loc", "extra", "raw", "shorthand"]);
/** The tree of a program without places, and without what does not matter: braces around a single statement, and empty statements. */
const treeOf = (code: string): string => JSON.stringify(parse(code, { sourceType: "module", attachComment: false, plugins: ["estree"] }).program.body, (key, value) => {
  if (PLACES.has(key)) return undefined;
  if (Array.isArray(value)) return value.filter((node) => node?.type !== "EmptyStatement" && !(node?.type === "ExportNamedDeclaration" && !node.declaration && !node.specifiers.length));
  return value?.type === "BlockStatement" && value.body.length === 1 ? value.body[0] : value;
});
const viteTree = async (source: string) => treeOf((await transformWithOxc(source, "program.ts", { target: "esnext", sourcemap: false, typescript: { onlyRemoveTypeImports: true } })).code);

describe("taking the types out", () => {
  test("gives the same programs as Vite, for every file of the framework and of this site", async () => {
    const files = [...listFiles("{src,ui/src,material/src,shared,plugins}/**/*.ts"), ...listFiles("../src/**/*.ts")].filter((file) => !file.endsWith(".d.ts"));
    expect(files.length).toBeGreaterThan(1000);
    for (const file of files) {
      const source = readFileSync(ROOT + file, "utf8");
      const code = strip(source);
      expect(code.split("\n").length, file).toBe(source.split("\n").length);
      // Vite writes these in another way. The test below has them.
      if (JSON.stringify(parseTypes(source)).includes("TSParameterProperty")) continue;
      expect(treeOf(withoutGuards(code)) === (await viteTree(source)), file).toBe(true);
    }
  });

  const run = (source: string): unknown => new Function("$guard", strip(source).replace("export default", "return"))(() => {});
  test.each([
    ["a type of a result over several lines", "const f = (a: number): {\n  b: number;\n} => ({ b: a });\nexport default f(2).b;", 2],
    ["types of an async function over several lines", "const f = async <\n  T,\n>(a: T) => a;\nexport default typeof f(1).then;", "function"],
    ["a cast at the end of a line", "const a = [1, 2] as number[]\n;[3].forEach((x) => a.push(x))\nexport default a.length;", 3],
    ["a cast before a line that starts with a bracket", "let n = 0\nconst f = (() => { n++; return 1 }) as () => number\n(n as number) + 1\nexport default n;", 0],
    ["a type before a line that starts with a bracket", "const f = () => 5\ntype A = string\n(1 + 1)\nexport default typeof f;", "function"],
    ["a loop with one line and a cast", "let n = 0;\nfor (let i = 0 as number; i < 3; i++) n += i as number\nexport default n;", 3],
    ["names that are kept by a constructor", "class A { constructor(private readonly a = 1, public b: number, c = 2) {} sum() { return this.a + this.b + ('c' in this ? 100 : 0); } }\nexport default new A(undefined, 4).sum();", 5],
    ["the same after super()", "class A { x = 1 }\nclass B extends A { constructor(readonly y: number) { super(); } }\nexport default new B(2).x + new B(2).y;", 3],
    ["abstract classes, fields without a value, and overloads", "abstract class A<T> { declare a: T; b!: number; c?: string; [key: string]: unknown; abstract d(): void; e(): number; e(x?: T): number { return 7; } private static f = 1; }\nclass B extends A<string> implements Iterable<number> { d() {} *[Symbol.iterator]() {} }\nexport default new B().e();", 7],
    ["casts, calls, and marks", "const a = { b: { c: 1 } as { c: number } | null };\nconst id = <T,>(x: T): T => x;\nexport default (id<number>(a.b!.c) satisfies number) + new Map<string, number>([['a', 1]]).get('a')!;", 2],
    ["`this` as the first argument", "function f(this: { a: number }, b: number) { return this.a + b; }\nexport default f.call({ a: 1 }, 2);", 3],
  ])("%s", (_name, source, result) => expect(run(source)).toBe(result));
});

describe("the program", () => {
  test("gets its places from the transform of the framework, and keeps its lines", () => {
    const code = built(`import { Column, remember, mutableStateOf } from "compose-typescript";\nimport { Text } from "compose-typescript/ui";\nconst App = () => {\n  const a = remember(() => mutableStateOf(0));\n  Column(() => Text(\`\${a.value}\`));\n};\nexport default App;`);
    expect(code).toContain('$r("playground:0", remember, ');
    expect(code.split("\n")[4]).toContain('$c("playground:1", Column, ');
    expect(code).toMatch(/import \{ .*\$c.* \} from "compose-typescript\/runtime";\n$/);
  });
  test("needs only the modules that it uses", () => {
    const source = `import { Column, Modifier } from "compose-typescript";\nimport { Button, type ButtonProps, Foo } from "compose-typescript/ui";\nimport { Typography } from "compose-typescript/material";\nconst a: Foo = Column;\n${App}`;
    const { program } = compile(source, MODULES);
    // Foo is a type that is not marked as one, and Typography is not used. Neither may be asked for.
    expect(program!.modules).toEqual(["compose-typescript", "compose-typescript/runtime"]);
    expect(program!.code).not.toMatch(/Modifier|Typography|ButtonProps|Foo/);
  });
  test("has a guard in every loop and function", () => {
    const code = built(`let i = 0;\nwhile (i < 1) i++;\ndo { i++ } while (i < 3)\nfor (const a of [1]) for (const b in {}) i += a;\nconst f = () => 1, g = () => ({ a: 1 });\ntry { f() } catch { g() } finally { i = 0 }\nclass A { m() {} }\n${App}`);
    expect(code.match(/\$guard\(\)/g)).toHaveLength(4 + 2 + 2 + 1 + 1);
  });
});

describe("a problem has its line and says what to do", () => {
  test.each([
    ["const a = 1;\nconst b = (;\n", 2, /Unexpected token/],
    ["\n\nenum Side { Left }", 3, /union of texts/],
    ["namespace A { export const a = 1 }", 1, /An object does the same/],
    [`import { useState } from "react";\nuseState();\n${App}`, 1, /"react" is not here/],
    [`\nimport { a } from "./other";\na();\n${App}`, 2, /only this one file/],
    [`import { Text } from "compose-typescript";\nText();\n${App}`, 1, /has no Text\. Import it from "compose-typescript\/ui"/],
    [`import { Column,\n  Nothing } from "compose-typescript";\nNothing(Column);\n${App}`, 2, /has no Nothing/],
    [`import Text from "compose-typescript/ui";\nText();\n${App}`, 1, /Write the name in braces/],
    [`const a = () => import("lodash");\n${App}`, 1, /"lodash" is not here/],
    [`export * from "https://evil.example/a.js";\n${App}`, 1, /is not here/],
    ["const f = () => {\n  const \\u0024guard = 1;\n};", 2, /name of the playground/],
    [`import { a } from "constructor";\na();\n${App}`, 1, /is not here/],
  ])("%j", (source, line, message) => {
    expect(problemOf(source)).toMatchObject({ line, message: expect.stringMatching(message) });
  });
  test("a program without a default export", () => expect(problemOf("const App = () => {};")).toEqual({ message: expect.stringContaining("export default App;") }));
  test("thousands of brackets do not take the page down", () => expect(problemOf("(".repeat(50_000))?.message).toBeTruthy());
});
