import type { Plugin } from "vite";
import catalog from "../../vscode/src/catalog/catalog.generated.json" with { type: "json" };
import type { Composable, Parameter } from "../../vscode/src/catalog/catalog.ts";
import type { CompletionNames } from "../shared/playground/editor/names.ts";
import { readApi, type ApiEntry, type ApiOption } from "./api-reference.ts";

/** What to write for a value until people change it. The catalog has done the same for its own. */
const placeholder = ({ name, type }: { name: string; type: string }): string => {
  if (type.includes("=>") || type === "Content") return "() => {}";
  if (/^(?:string|")/.test(type)) return '""';
  return type === "number" ? "0" : name;
};
const requiredOf = (options: ApiOption[]): string => options.filter(({ required }) => required).map((option) => `${option.name}: ${placeholder(option)}`).join(", ");
const parametersOf = ({ parameters }: ApiEntry): Parameter[] => parameters.map((parameter) => {
  const optional = !parameter.required;
  if (parameter.options.length) return { kind: "options", optional, required: requiredOf(parameter.options) };
  return parameter.type === "Content" ? { kind: "content", optional } : { kind: "value", optional, text: placeholder(parameter) };
});

/** `Button({ $ }, () => { $ })`, where every "$" is a place to write something. */
const callOf = (parameters: readonly Parameter[]): string => {
  const isKey = ({ text }: Parameter) => /^key[1-9]$/.test(text ?? "");
  const needed = parameters.filter((parameter) => !parameter.optional && !(isKey(parameter) && parameter.text !== "key1"));
  return needed.map((parameter) => {
    if (parameter.kind === "content") return "() => {\n\t$\n}";
    if (parameter.kind === "options") return parameter.required ? `{ ${withFields(parameter.required)} }` : "{ $ }";
    return withFields(isKey(parameter) ? "true" : (parameter.text ?? "$"));
  }).join(", ");
};
const withFields = (text: string): string => text.replace(/""|\(\) => \{\}|\b0\b/g, (value) => (value === '""' ? '"$"' : value === "0" ? "$" : "() => {$}"));

/** The list of the extension for VS Code. It has every name once, so the components that both design systems have come from the types. */
export const readNames = (entries: readonly ApiEntry[]): CompletionNames => {
  const composables = Object.entries(catalog.composables as unknown as Record<string, Composable>)
    .map(([name, { from, parameters, doc = "" }]): CompletionNames["composables"][number] => [name, from, parameters ? callOf(parameters) : null, doc]);
  const known = new Set(composables.map(([name, from]) => `${from} ${name}`));
  const others = entries.filter(({ name, from, isComponent }) => isComponent && from.startsWith("compose-typescript/material") && !known.has(`${from} ${name}`))
    .map((entry): CompletionNames["composables"][number] => [entry.name, entry.from, callOf(parametersOf(entry)), entry.doc.split("\n")[0]]);
  return { composables: [...composables, ...others], modifiers: catalog.modifiers.map(({ name, signature, doc }: { name: string; signature: string; doc: string }) => [name, signature, doc]) };
};

/** "virtual:playground-names": what the editor offers while somebody types. */
const playgroundNames = (): Plugin => {
  const ID = "virtual:playground-names";
  return {
    name: "website:playground-names",
    resolveId: (id) => (id === ID ? { id: `\0${ID}`, moduleSideEffects: false } : null),
    load(id) {
      if (id !== `\0${ID}`) return null;
      return this.environment.config.consumer === "client" ? `export default JSON.parse(${JSON.stringify(JSON.stringify(readNames(readApi().entries)))});` : "export default null;";
    },
  };
};
export default playgroundNames;
