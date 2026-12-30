// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseAst } from "vite";
import { expect, it } from "vitest";
// @ts-expect-error plain JS module
import { checkPageExports, PAGE_EXPORTS } from "../plugin/checks/unknown-page-export.js";

const namesIn = (code: string): string[] => (checkPageExports(parseAst(code, { lang: "ts" }), code) as { message: string }[]).map(({ message }) => /exports (\S+),/.exec(message)![1]);

it("names what a page exports and nobody looks at", () => {
  expect(namesIn('export const metadata = {}; export function helper() {} export class Shop {} export enum Size { S }')).toEqual(["metadata", "helper", "Shop", "Size"]);
  expect(namesIn('const a = 1; export { a, a as meta, a as b }; export { c } from "./c.ts"; export const { d, e: [f], ...g } = a;')).toEqual(["a", "b", "c", "d", "f", "g"]);
});

it("is quiet about types, everything that a page can export, and what somebody meant", () => {
  const types = 'export type A = 1; export interface B {} export type { C } from "./c.ts"; export { type D } from "./c.ts"; export declare const E: 1;';
  expect(namesIn(types)).toEqual([]);
  expect(namesIn((PAGE_EXPORTS as string[]).filter((name) => name !== "default").map((name) => `export const ${name} = 1;`).join("\n") + "\nexport default () => {};")).toEqual([]);
  expect(namesIn("// compose-ignore unknown-page-export: read by our own script\nexport const order = 3;")).toEqual([]);
});

it("knows every export of PageModule, and the page about pages names them all", () => {
  const source = readFileSync(join(import.meta.dirname, "../src/router/page.ts"), "utf8");
  const body = source.slice(source.indexOf("export interface PageModule {")).split("\n}")[0];
  expect([...body.matchAll(/^ {2}(\w+)\??:/gm)].map(([, name]) => name).sort()).toEqual([...PAGE_EXPORTS].sort());
  const page = readFileSync(join(import.meta.dirname, "../website/content/docs/pages.md"), "utf8");
  for (const name of PAGE_EXPORTS as string[]) expect(page, name).toMatch(name === "default" ? /default export/ : new RegExp(`\`${name}(\\(\\))?\``));
});
