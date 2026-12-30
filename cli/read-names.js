import { endOfTypes, readCode } from "./read-code.js";
import { readImports } from "./read-imports.js";

const DECLARES = /^(const|let|var|function|class|interface|type|enum|namespace)$/;
const MODIFIER = /^(readonly|private|public|protected|static|declare|abstract|override|accessor|async|get|set)$/;

/** The names that a pattern makes, such as `{ a, b: c = 1, ...rest }`, and some of its default values, which does no harm. */
const namesIn = (tokens, from, to) => {
  const names = [];
  for (let i = from; i <= to; i++) {
    if (tokens[i].kind !== "word") continue;
    if (/^([,{[(:]|\.\.\.)$/.test(tokens[i - 1]?.text) && /^([,}\])=:?])$/.test(tokens[i + 1]?.text)) names.push(tokens[i].text);
  }
  return names;
};

/** Whether the brackets that begin at `open` are those of a function, and not of a call. */
const areParameters = (tokens, open) => {
  let next = tokens[open].pair + 1;
  if (tokens[next]?.text === "=>") return true;
  if (tokens[open - 1]?.text === "catch") return true;
  if (tokens[next]?.text === "{") return !/^(if|for|while|switch|with)$/.test(tokens[open - 1]?.text);
  if (tokens[next]?.text !== ":") return false;
  // With a type: (a: string): Promise<void> => ...
  for (next++; next < tokens.length; next++) {
    const { text, pair, kind } = tokens[next];
    if (text === "=>") return true;
    if (kind === "sign" && /^[;,)\]}=]$/.test(text)) return false;
    if (text === "{") return tokens[next - 1].text !== ":" || tokens[pair + 1]?.text === "{" || tokens[pair + 1]?.text === "=>";
    const types = endOfTypes(tokens, next);
    next = types > 0 ? types : pair > next ? pair : next;
  }
  return false;
};

/** Every name that the file gives to something of its own. */
const declaredNames = (tokens, isImport) => {
  const names = new Set();
  tokens.forEach(({ kind, text, pair, start }, i) => {
    if (isImport(start)) return;
    const next = tokens[i + 1];
    if (kind === "word" && DECLARES.test(text) && next && tokens[i - 1]?.text !== ".") {
      const name = next.text === "*" ? tokens[i + 2] : next;
      if (name?.kind === "word") names.add(name.text);
      else if (next.pair > i && /^(const|let|var)$/.test(text)) for (const each of namesIn(tokens, i + 1, next.pair)) names.add(each);
      if (!/^(const|let|var)$/.test(text)) return;
      // const a = 1, b = 2
      for (let k = i + 1; k < tokens.length && tokens[k].text !== ";" && !DECLARES.test(tokens[k].text); k = Math.max(k, tokens[k].pair ?? 0) + 1) {
        if (tokens[k].text === ",") for (const each of namesIn(tokens, k + 1, Math.max(k + 1, tokens[k + 1]?.pair ?? 0))) names.add(each);
        else if (tokens[k].pair < k) break;
      }
    } else if (kind === "word" && next?.text === "=>") names.add(text);
    else if (text === "(" && pair > i && areParameters(tokens, i)) for (const each of namesIn(tokens, i, pair)) names.add(each);
  });
  return names;
};

/** Whether the word at `i` is the name of a property: in an object, a type, or a class. */
export const isKey = (code, tokens, i) => {
  const [before, own, next, after] = [tokens[i - 1], tokens[i], tokens[i + 1], tokens[i + 2]];
  const isFirst = !before || /^[{,;}]$/.test(before.text) || MODIFIER.test(before.text);
  if (next?.text === "(") return Boolean(before) && isFirst && /^[{:]$/.test(tokens[next.pair + 1]?.text);
  if (next?.text !== ":" && !(next?.text === "?" && after?.text === ":")) return false;
  // A type can have its members on lines of their own, without a sign between them.
  return isFirst || (code.slice(before.end, own.start).includes("\n") && !/^(\?|:|=>|[=(|&<+-])$/.test(before.text));
};

/**
 * What a file uses of the framework. `uses` are the places of an imported name: `{ i, source, name, local, last }`, where `last` is the
 * last token of the name (`ui.Dialog` has three), with `isOwn` when the file also has something of its own with that name. Then nobody can
 * tell the two apart without a compiler. With `places`, names of 0.1 count as if they came from the entry where they are now.
 */
export const readNames = (code, places) => {
  const read = readCode(code);
  const { tokens } = read;
  const { imports, whole } = readImports(code, read);
  const isImport = (place) => imports.some(({ start, end }) => place >= start && place < end);
  const placeOf = (source, name) => places?.get(source)?.get(name) ?? source;
  const names = new Map();
  const spaces = new Map();
  for (const { kind, names: items, all, source } of imports) {
    if (kind !== "import") continue;
    if (all) spaces.set(all, source);
    for (const { name, local } of items ?? []) names.set(local, { name, source: placeOf(source, name) });
  }
  const declared = names.size || spaces.size ? declaredNames(tokens, isImport) : new Set();
  const uses = [];
  tokens.forEach(({ kind, text, start }, i) => {
    if (kind !== "word" || /^(\.|\?\.|#)$/.test(tokens[i - 1]?.text) || isImport(start)) return;
    const isOwn = declared.has(text);
    if (spaces.has(text) && tokens[i + 1]?.text === "." && tokens[i + 2]?.kind === "word") uses.push({ i, last: i + 2, source: placeOf(spaces.get(text), tokens[i + 2].text), name: tokens[i + 2].text, local: text, isOwn, isMember: true });
    else if (names.has(text) && !isKey(code, tokens, i)) uses.push({ i, last: i, ...names.get(text), local: text, isOwn });
  });
  return { ...read, imports, whole, uses, declared };
};

/** The index of `(` when the name that ends at `last` is called there, also with types: `Name<City>(...)`. -1 when it is not. */
export const callAt = (tokens, last) => {
  const types = endOfTypes(tokens, last + 1);
  const open = types > 0 ? types + 1 : last + 1;
  return tokens[open]?.text === "(" && tokens[open].kind === "sign" ? open : -1;
};
