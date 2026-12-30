import { insertBracket, insertCompletionText, pickedCompletion, snippet, type Completion, type CompletionContext, type CompletionResult } from "@codemirror/autocomplete";
import { ensureSyntaxTree, syntaxTree } from "@codemirror/language";
import type { EditorView } from "@codemirror/view";
import { addImport, importedNames } from "./add-import.ts";
import type { Names } from "./names.ts";

const shortName = (from: string): string => from.replace(/^compose-typescript\/?/, "") || "framework";

/** Writes the name with what it needs, and imports it. */
const insertWithImport = (name: string, from: string, template: string) => (view: EditorView, completion: Completion, start: number, end: number): void => {
  const added = addImport(view.state.doc.toString(), name, from);
  // With "(" behind the word, only the name was missing.
  const isCall = view.state.sliceDoc(end, end + 1) === "(";
  snippet(isCall ? name : template)(view, completion, start, end);
  if (added) view.dispatch({ changes: added, annotations: pickedCompletion.of(completion) });
};

/** Writes the name of what is behind a dot, and imports what is before it. A method gets its bracket as if somebody had typed it. */
const insertMember = (root: string, from: string | undefined, isMethod = false) => (view: EditorView, completion: Completion, start: number, end: number): void => {
  const added = from && addImport(view.state.doc.toString(), root, from);
  view.dispatch({ ...insertCompletionText(view.state, completion.label, start, end), annotations: pickedCompletion.of(completion) });
  const bracket = isMethod && view.state.sliceDoc(view.state.selection.main.head).match(/^\(/) === null && insertBracket(view.state, "(");
  if (bracket) view.dispatch(bracket);
  if (added) view.dispatch({ changes: added });
};

/** "$" is a place to write in our lists, and "${}" in those of the editor. */
const asTemplate = (text: string): string => text.replaceAll("$", "${}");

/** On a slow computer the editor may not have read the text up to here yet. */
const treeAt = ({ state, pos }: CompletionContext) => ensureSyntaxTree(state, pos) ?? syntaxTree(state);

/** The object before the "." at this place: `Modifier` for `Modifier.padding(8).back`. */
const rootBefore = (context: CompletionContext): string | null => {
  let node = treeAt(context).resolveInner(context.pos, -1);
  while (node.name !== "MemberExpression") {
    if (!node.parent || node.name === "ArgList" || node.name === "Script") return null;
    node = node.parent;
  }
  let first = node.firstChild;
  while (first && /^(?:MemberExpression|CallExpression)$/.test(first.name)) first = first.firstChild;
  return first?.name === "VariableName" ? context.state.sliceDoc(first.from, first.to) : null;
};

const isPlainText = (context: CompletionContext): boolean => /String|Comment|RegExp/.test(treeAt(context).resolveInner(context.pos, -1).name);

/** Completion from a list. It knows the names of the framework, and those that the program has itself; it does not know types. */
export const completeNames = (names: Names) => {
  const composables = names.composables.map(([name, from, call, doc]) => ({ name, from, call, doc }));
  const known = new Set(composables.map(({ name, from }) => `${from} ${name}`));
  const others = Object.entries(names.modules).flatMap(([from, all]) => (from === "compose-typescript/runtime" ? [] : all.filter((name) => !known.has(`${from} ${name}`)).map((name) => ({ name, from }))));
  const modifiersOf = (root: string): Completion[] => names.modifiers.map(([label, signature, doc]) => ({
    label, detail: signature, info: doc || undefined, type: "method", apply: insertMember(root, root === "Modifier" ? "compose-typescript" : undefined, true),
  }));

  return (context: CompletionContext): CompletionResult | null => {
    const word = context.matchBefore(/[\w$]*/)!;
    if (isPlainText(context)) return null;
    const code = context.state.doc.toString();
    const imported = importedNames(code);

    if (context.state.sliceDoc(word.from - 1, word.from) === ".") {
      const root = rootBefore(context);
      if (!root) return null;
      // `hover((m) => m.background(...))`
      if (root === "Modifier" || root === "m") return { from: word.from, options: modifiersOf(root), validFor: /^\w*$/ };
      const from = imported.get(root) ?? Object.keys(names.members).find((module) => names.members[module][root]);
      const members = from && names.members[from]?.[root];
      return members ? { from: word.from, options: members.map((label) => ({ label, type: "property", apply: insertMember(root, from) })), validFor: /^\w*$/ } : null;
    }
    if (word.from === word.to && !context.explicit) return null;

    const modules = new Set(imported.values());
    /** A name that is imported is meant from there. Otherwise the design system that is in use comes first. */
    const isMeant = ({ name, from }: { name: string; from: string }) => !imported.has(name) || imported.get(name) === from;
    const boost = (from: string) => (modules.has(from) ? 2 : from.startsWith("compose-typescript/material") ? -1 : 0);
    const options: Completion[] = [
      ...composables.filter(isMeant).map(({ name, from, call, doc }) => ({
        label: name, detail: shortName(from), info: doc || undefined, type: "function", boost: boost(from) + 1,
        apply: insertWithImport(name, from, call === null ? `${name}(${"${}"})` : `${name}(${asTemplate(call)})`),
      })),
      ...others.filter(isMeant).map(({ name, from }) => ({ label: name, detail: shortName(from), type: /^[A-Z]/.test(name) ? "constant" : "function", boost: boost(from), apply: insertWithImport(name, from, name) })),
    ];
    return { from: word.from, options, validFor: /^[\w$]*$/ };
  };
};
