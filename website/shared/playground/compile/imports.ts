import type { FrameworkFiles } from "../files.ts";
import { childrenOf, problemAt, type Problem, type SyntaxNode } from "./syntax.ts";

type Modules = FrameworkFiles["modules"];

/** The first module that has a name. The framework itself comes first, and tools for building not at all. */
export const moduleOf = (modules: Modules, name: string): string | undefined => Object.keys(modules).find((from) => modules[from].includes(name));

/** Every name that is read somewhere. `a.name` and `{ name: 1 }` are none. */
const namesIn = (ast: SyntaxNode): Set<string> => {
  const names = new Set<string>();
  const visit = (node: SyntaxNode): void => {
    if (node.type === "ImportDeclaration") return;
    if (node.type === "Identifier") return void names.add(node.name);
    for (const child of childrenOf(node)) {
      const isOnlyAName = !node.computed && ((child === node.property && node.type === "MemberExpression") || (child === node.key && !node.shorthand));
      if (!isOnlyAName) visit(child);
    }
  };
  visit(ast);
  return names;
};

export interface Imports {
  code: string;
  /** What the program needs. */
  modules: string[];
  problems: Problem[];
}

/**
 * Looks at every import. Names that are never used are taken out, as TypeScript does it: they may be types, which are not in the
 * files. The rest has to be there, because a browser does not say in which line a name is that does not exist.
 */
export const readImports = (code: string, ast: SyntaxNode, modules: Modules): Imports => {
  const problems: Problem[] = [];
  const found = new Set<string>();
  const used = namesIn(ast);
  let result = code;
  const blank = (from: number, to: number) => { result = result.slice(0, from) + result.slice(from, to).replace(/[^\n\r]/g, " ") + result.slice(to); };

  const knows = (source: SyntaxNode): boolean => {
    const name = String(source.value);
    if (Object.hasOwn(modules, name)) return Boolean(found.add(name));
    const message = /^[./]/.test(name)
      ? "There is only this one file, so there is nothing to import from here."
      : `"${name}" is not here. The playground has compose-typescript with its own parts, such as compose-typescript/ui and compose-typescript/material, and no other packages.`;
    problems.push(problemAt(message, code, source.start));
    return false;
  };
  const checkName = (from: string, imported: SyntaxNode) => {
    const name: string = imported.name ?? imported.value;
    if (modules[from].includes(name)) return;
    const other = moduleOf(modules, name);
    problems.push(problemAt(`"${from}" has no ${name}. ${other ? `Import it from "${other}".` : "If it is a type, write import type."}`, code, imported.start));
  };

  const visit = (node: SyntaxNode): void => {
    if (node.type === "ImportDeclaration") {
      const unused = node.specifiers.filter((specifier: SyntaxNode) => !used.has(specifier.local.name));
      if (node.specifiers.length && unused.length === node.specifiers.length) return blank(node.start, node.end);
      if (!knows(node.source)) return;
      for (const specifier of node.specifiers as SyntaxNode[]) {
        if (unused.includes(specifier)) {
          const comma = /^\s*,/.exec(code.slice(specifier.end))?.[0].length ?? 0;
          blank(specifier.start, specifier.end + comma);
        } else if (specifier.type === "ImportSpecifier") checkName(node.source.value, specifier.imported);
        else if (specifier.type === "ImportDefaultSpecifier") problems.push(problemAt(`"${node.source.value}" has no default export. Write the name in braces: import { ${specifier.local.name} } from ...`, code, specifier.start));
      }
      return;
    }
    if (/^Export(?:Named|All)Declaration$/.test(node.type) && node.source && knows(node.source)) {
      for (const specifier of (node.specifiers ?? []) as SyntaxNode[]) if (specifier.type === "ExportSpecifier") checkName(node.source.value, specifier.local);
    }
    if (node.type === "ImportExpression" && node.source.type === "Literal") knows(node.source);
    childrenOf(node).forEach(visit);
  };
  visit(ast);
  return { code: result, modules: [...found], problems };
};
