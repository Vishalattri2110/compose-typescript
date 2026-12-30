import { NAMES } from "./new-names.js";
import { applyEdits, readCode } from "./read-code.js";
import { readNames } from "./read-names.js";
import { writeImport } from "./rewrite-imports.js";

/** Where the old name is in an import: `import { type A as B }` has it before "as". */
const placeIn = (statement, name) => {
  const { tokens } = readCode(statement.text);
  const found = tokens.findIndex(({ text }, i) => text === name && /^([{,]|type)$/.test(tokens[i - 1]?.text) && !(text === "type" && tokens[i + 1]?.kind === "word"));
  return { start: statement.start + tokens[found].start, end: statement.start + tokens[found].end };
};

/** `{ Name }` in an object, or in `export { Name }`. */
const isShort = (tokens, i) => /^[{,]$/.test(tokens[i - 1]?.text) && /^[},]$/.test(tokens[i + 1]?.text);
/** Whether the word is in the brackets of `export { ... }`. */
const isExported = (tokens, i) => {
  let k = i - 1;
  while (k > 0 && tokens[k].text !== "{") k = tokens[k].pair < k ? tokens[k].pair - 1 : k - 1;
  return tokens[k - 1]?.text === "export" || (tokens[k - 1]?.text === "type" && tokens[k - 2]?.text === "export");
};

/** Renames what is imported from the framework, in the import and in the file. Gives back the new code and what changed. */
export const rewriteNames = (code) => {
  const { tokens, imports, whole, uses, declared, isWhole } = readNames(code);
  const edits = [];
  const changes = new Set();
  const isTaken = (name) => declared.has(name) || tokens.some(({ kind, text }) => kind === "word" && text === name);
  /** Old local name to the new one. */
  const renamed = new Map();

  for (const each of imports) {
    const table = NAMES[each.source] ?? {};
    const old = (each.names ?? []).filter(({ name }) => Object.hasOwn(table, name));
    if (!old.length) continue;
    const gone = new Set();
    const texts = new Map();
    for (const item of old) {
      const to = table[item.name];
      changes.add(`${item.name} -> ${to}`);
      const isPlain = item.local === item.name && !/\sas\s/.test(item.text);
      const twin = each.kind === "import" && imports.find((other) => other.kind === "import" && other.source === each.source && other.names?.some(({ name }) => name === to));
      if (isPlain && twin && isWhole && !declared.has(item.local) && (each.isType || !twin.isType)) {
        gone.add(item);
        renamed.set(item.local, twin.names.find(({ name }) => name === to).local);
        continue;
      }
      // Whoever imports it from this file, or has something else with the new name, keeps the old one here.
      const keepsOld = isPlain && (each.kind === "export" || !isWhole || declared.has(item.local) || isTaken(to));
      const text = keepsOld ? `${to} as ${item.name}` : to;
      edits.push({ ...placeIn(each, item.name), text });
      texts.set(item, item.text.replace(item.name, text));
      if (isPlain && !keepsOld) renamed.set(item.local, to);
    }
    if (!gone.size) continue;
    // The whole statement is written again, so what was changed in it goes there too.
    const inside = edits.filter(({ start }) => start >= each.start && start < each.end);
    for (const edit of inside) edits.splice(edits.indexOf(edit), 1);
    const names = each.names.filter((item) => !gone.has(item)).map((item) => texts.get(item) ?? item.text);
    edits.push({ start: each.start, end: each.end + (names.length || code[each.end] !== "\n" ? 0 : 1), text: names.length ? writeImport(each, names, each.source) : "" });
  }

  if (isWhole) for (const { i, last, name, local, source, isOwn, isMember } of uses) {
    if (isOwn) continue;
    const { start, end } = tokens[last];
    if (isMember) {
      const to = NAMES[source] && Object.hasOwn(NAMES[source], name) && NAMES[source][name];
      if (to) { edits.push({ start, end, text: to }); changes.add(`${name} -> ${to}`); }
    } else if (renamed.has(local)) {
      const to = renamed.get(local);
      edits.push({ start, end, text: !isShort(tokens, i) ? to : isExported(tokens, i) ? `${to} as ${local}` : `${local}: ${to}` });
    }
  }
  for (const { start, source, name } of whole) {
    const to = name && NAMES[source]?.[name];
    if (!to) continue;
    const at = code.indexOf(name, start + source.length + 2);
    edits.push({ start: at, end: at + name.length, text: to });
    changes.add(`${name} -> ${to}`);
  }
  return { code: applyEdits(code, edits), changes: [...changes] };
};
