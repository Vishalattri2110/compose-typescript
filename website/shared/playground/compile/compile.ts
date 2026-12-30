import { parse } from "@babel/parser";
import { transformComposables } from "../../../../plugin/transform-composables.js";
import type { FrameworkFiles } from "../files.ts";
import { readImports } from "./imports.ts";
import { stripTypes } from "./strip-types.ts";
import type { Problem, SyntaxNode } from "./syntax.ts";

/** Something that runs, and the modules it needs. */
export interface Program { code: string; modules: string[] }
export type Compiled = { program: Program; problems?: undefined } | { program?: undefined; problems: Problem[] };

/** The transform adds imports of this one. */
const RUNTIME = "compose-typescript/runtime";
const NO_DEFAULT = "Nothing says which composable to show. Add it as the last line: export default App;";

const parseAs = (code: string, plugins: ("typescript" | "estree")[]): SyntaxNode => parse(code, { sourceType: "module", attachComment: false, plugins }).program as unknown as SyntaxNode;

const hasDefault = (ast: SyntaxNode): boolean => ast.body.some((node: SyntaxNode) =>
  node.type === "ExportDefaultDeclaration" || node.specifiers?.some((specifier: SyntaxNode) => node.type === "ExportNamedDeclaration" && specifier.exported?.name === "default"));

const messageOf = (error: { message: string }): string => error.message.replace(/\s*\(\d+:\d+\)$/, "").replace(/\.?$/, ".");

/** What the build of an app does, in the browser: the types go, and every composable gets its place. Lines keep their numbers. */
export const compile = (source: string, modules: FrameworkFiles["modules"]): Compiled => {
  try {
    const stripped = stripTypes(source, parseAs(source, ["typescript", "estree"]));
    if (stripped.problems.length) return { problems: stripped.problems };
    const ast = parseAs(stripped.code, ["estree"]);
    const imports = readImports(stripped.code, ast, modules);
    if (imports.problems.length) return { problems: imports.problems };
    if (!hasDefault(ast)) return { problems: [{ message: NO_DEFAULT }] };
    const code: string = transformComposables(imports.code, ast, "playground", { memoize: true })?.code ?? imports.code;
    return { program: { code, modules: [...new Set([...imports.modules, RUNTIME])] } };
  } catch (error) {
    if (error instanceof SyntaxError && "loc" in error) {
      const { line, column } = error.loc as { line: number; column: number };
      return { problems: [{ message: messageOf(error), line, column: column + 1 }] };
    }
    // Brackets in brackets, thousands of times.
    if (error instanceof RangeError) return { problems: [{ message: "This code is nested too deeply to be read." }] };
    throw error;
  }
};
