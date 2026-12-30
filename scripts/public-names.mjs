/**
 * Keeps the promise that names stay: tests/public-names.txt has every public name of every entry, with the options of functions and the members
 * of everything else. A test compares it with the source.
 *
 *   node scripts/public-names.mjs              after something new became public: writes it down
 *   node scripts/public-names.mjs --removed    also takes out what is gone, on purpose, for the next version like 2.0
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { SymbolFlags, TypeFlags } from "typescript/sync";
import { FRAMEWORK, has, sourceEntries, withFramework } from "./framework-api.mjs";

export const LIST = join(FRAMEWORK, "tests/public-names.txt");
/** The plugin writes these imports, and nobody else. */
const NOT_FOR_PEOPLE = /\/(hot|runtime)$/;
const PROPS = /(Props|Look|Defaults)$/;
/** Written in JavaScript, with their types next to them. */
const DECLARED = [
  { from: "compose-typescript/vite", file: "plugin/index.d.ts" }, { from: "compose-typescript/eslint", file: "plugin/eslint.d.ts" },
  { from: "compose-typescript-pictures", file: "pictures/index.d.ts" },
];
/** Symbols have others, with a number that changes. */
const NAME = /^[\w$-]+$/;

const textBefore = (node) => node.getFullText().slice(0, node.getFullText().length - node.getText().length);
/** Whether a declaration, or the statement around it, begins with a comment that has the tag. */
const isInternal = (symbol) => {
  for (let node = symbol.declarations?.[0]?.resolve(); node?.parent; node = node.parent) {
    if (/\/\*\*(?:(?!\*\/)[\s\S])*@internal\b(?:(?!\*\/)[\s\S])*\*\/\s*$/.test(textBefore(node))) return true;
    // From a name to its statement: const name = ..., in a list of declarations.
    if (!/^(VariableDeclaration|VariableDeclarationList)$/.test(kindOf(node))) return false;
  }
  return false;
};
/** The types of `A | B`, or the one there is. */
const kindsOf = (type) => (has(type.flags, TypeFlags.Union) ? type.getTypes() : [type]);
const kindOf = (node) => (node.declarationList ? "VariableStatement" : node.declarations ? "VariableDeclarationList" : node.name && node.initializer !== undefined && node.parent?.declarations ? "VariableDeclaration" : "");

/** `Map("compose-typescript/ui" -> Map("Dialog" -> Set("open", ...)))` */
export const readPublicNames = () => withFramework(({ checker, callsOf, exportsOf, isOptions: isInSource }) => {
  const isOurs = ({ declarations }) => /\/(src|plugin|pictures)\/(?!.*node_modules)/.test(declarations?.[0]?.path ?? "");
  const isOptions = (type) => {
    const properties = checker.getPropertiesOfType(type);
    return isInSource(type) || (has(type.flags, TypeFlags.Object | TypeFlags.Intersection) && !checker.isArrayLikeType(type) && !callsOf(type).length && properties.length > 0 && properties.every((p) => isOurs(p) && has(p.flags, SymbolFlags.Property)));
  };
  const optionsOf = (symbol) => {
    const names = new Set();
    for (const call of callsOf(checker.getTypeOfSymbol(symbol))) for (const parameter of call.getParameters()) {
      const type = checker.getTypeOfSymbol(parameter);
      // An option of one kind of props is an option too, also when others do not have it.
      for (const each of kindsOf(checker.getNonNullableType(type))) if (isOptions(each)) {
        for (const option of checker.getPropertiesOfType(checker.getNonNullableType(each))) if (NAME.test(option.name)) names.add(option.name);
      }
    }
    return names;
  };
  const isPublic = (member) => {
    const node = member.declarations?.[0]?.resolve();
    return Boolean(node) && isOurs(member) && NAME.test(member.name) && !/@internal\b/.test(textBefore(node))
      && !(node.modifiers ?? []).some((m) => /^(private|protected)$/.test(m.getText()));
  };
  const membersOf = (type) => new Set(checker.getPropertiesOfType(type).filter(isPublic).map(({ name }) => name));
  /** Functions with their options, and everything else with its members. Those of props are written at the function that takes them. */
  const partsOf = (name, symbol) => {
    const parts = has(symbol.flags, SymbolFlags.Class | SymbolFlags.Interface) && !PROPS.test(name) ? [...membersOf(checker.getDeclaredTypeOfSymbol(symbol))] : [];
    // One name can be a type and a function.
    const type = has(symbol.flags, SymbolFlags.Value) && checker.getTypeOfSymbol(symbol);
    return new Set([...parts, ...(!type ? [] : callsOf(type).length ? optionsOf(symbol) : membersOf(type))]);
  };
  return new Map([...sourceEntries(), ...DECLARED].filter(({ from }) => !NOT_FOR_PEOPLE.test(from)).map(({ from, file }) => [from, new Map(exportsOf(file)
    .filter(({ symbol }) => !isInternal(symbol)).sort((a, b) => (a.name < b.name ? -1 : 1))
    .map(({ name, symbol }) => [name, partsOf(name, symbol)]))]));
});

const write = (entries) => [...entries].map(([entry, names]) => `${entry}\n${[...names].map(([name, parts]) => `  ${name}${parts.size ? `: ${[...parts].sort().join(" ")}` : ""}\n`).join("")}`).join("\n");

export const readList = () => {
  const entries = new Map();
  let names;
  for (const line of existsSync(LIST) ? readFileSync(LIST, "utf8").split("\n") : []) {
    if (!line) continue;
    if (!line.startsWith("  ")) { entries.set(line, (names = new Map())); continue; }
    const [name, parts = ""] = line.trim().split(": ");
    names.set(name, new Set(parts.split(" ").filter(Boolean)));
  }
  return entries;
};

/** What the first one has and the second one does not: "compose-typescript/ui: Dialog({ open })". */
export const missingIn = (from, to) => [...from].flatMap(([entry, names]) => [...names].flatMap(([name, parts]) => {
  const other = to.get(entry)?.get(name);
  return other ? [...parts].filter((part) => !other.has(part)).map((part) => `${entry}: ${name}, its "${part}"`) : [`${entry}: ${name}`];
}));

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [list, now] = [readList(), await readPublicNames()];
  const gone = missingIn(list, now);
  if (gone.length && !process.argv.includes("--removed")) {
    console.error(`These were public, and are gone:\n${gone.map((each) => `  ${each}`).join("\n")}\nNothing was written. If that is on purpose: node scripts/public-names.mjs --removed`);
    process.exitCode = 1;
  } else writeFileSync(LIST, write(now));
}
