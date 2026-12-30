import { END_REASONS, LOOK_AT, MEMBERS, OPTIONS, PLAIN, SWAPPED } from "./new-names.js";
import { lineOf, objectIn, readOptions, readParts } from "./read-code.js";
import { optionsOf, readCalls } from "./read-calls.js";
import { callAt, isKey } from "./read-names.js";
import { isFunction, isText, newValue, orderOf } from "./rewrite-calls.js";

/** Every old option, with what to write now. */
const ALL_OPTIONS = new Set(Object.values(OPTIONS).flatMap((table) => Object.values(table))
  .flatMap(({ rename = {}, values = {}, wrap = {} }) => [...Object.keys(rename), ...Object.keys(values), ...Object.keys(wrap)]));
const adviceFor = ({ rename = {}, values = {}, wrap = {} }) => ({
  ...Object.fromEntries(Object.entries(rename).map(([from, to]) => [from, `${from} is ${to} now`])),
  ...Object.fromEntries(Object.entries(values).map(([option, known]) => [option, Object.entries(known).map(([from, to]) => `${option} "${from}" is "${to}" now`).join(", ")])),
  ...Object.fromEntries(Object.entries(wrap).map(([option, what]) => [option, `${option} is ${what}`])),
});
const OLD_VALUES = new Map(Object.values(OPTIONS).flatMap((table) => Object.values(table)).flatMap(({ values = {} }) => Object.entries(values)));

/** The brackets around a token, or -1. */
const around = (tokens, i) => {
  for (let k = i - 1; k >= 0; k--) {
    if (tokens[k].pair > i) return k;
    if (tokens[k].pair < k) k = tokens[k].pair;
  }
  return -1;
};

/** What a word was given to: `const name = remember(() => new Word())`, `name: Word`, or `name instanceof Word`. */
const holderOf = (tokens, i) => {
  if (tokens[i - 1]?.text === "instanceof") return tokens[i - 2]?.text;
  for (let k = i - 1; k > Math.max(0, i - 16) && !/^[;}]$/.test(tokens[k].text); k--) {
    if (tokens[k].text !== "=" && tokens[k].text !== ":") continue;
    // const name: Type = ...
    const before = tokens[k - 1].text === "?" ? k - 2 : k - 1;
    const isType = tokens[k].text === "=" && tokens[before - 1]?.text === ":" && tokens[before - 2]?.kind === "word";
    const holder = tokens[isType ? before - 2 : before];
    return holder?.kind === "word" ? holder.text : undefined;
  }
};

/**
 * What `migrate` cannot change by itself in a file. `sure` are places that need a hand. `calls` get options from elsewhere, and `keys` are old
 * names of options in objects and types: both only count when the project has the other. `holders` are names of objects from MEMBERS.
 */
export const readLeftovers = (code, places) => {
  const options = readCalls(code, OPTIONS, places);
  const { tokens, uses, declared, imports, isWhole } = options;
  const sure = [];
  const calls = [];
  const keys = [];
  const add = (list, i, more) => list.push({ line: lineOf(code, tokens[i].start), ...more });
  const isFunctionHere = (name) => tokens.some(({ text }, i) => text === name && /^(const|let)$/.test(tokens[i - 1]?.text) && tokens[i + 1]?.text === "=" && isFunction(tokens, { first: i + 2, last: tokens.length - 1 }));

  if (!isWhole) {
    const isUsed = imports.some(({ source, names }) => names?.some(({ name }) => [OPTIONS, SWAPPED, PLAIN].some((table) => table[places?.get(source)?.get(name) ?? source]?.[name])));
    return { sure: isUsed ? [{ line: 1, text: "The brackets in this file could not be read, so no call in it was changed" }] : [], calls, keys, holders: new Map(), tokens };
  }

  for (const { name, rule, i, open, args, isOwn } of options.calls) {
    const advice = adviceFor(rule);
    if (open < 0) { add(calls, i, { name, advice, isHandedOn: true }); continue; }
    const { options: given, isElsewhere } = optionsOf(tokens, args[rule.at]);
    if (isElsewhere) add(calls, i, { name, advice });
    for (const { name: option, value, key, isShort } of given) {
      if (option === undefined) continue;
      if (isOwn && Object.hasOwn(rule.rename ?? {}, option)) add(sure, key, { text: `${name} is also the name of something of your own in this file. If this one is of compose-typescript: ${advice[option]}` });
      const known = rule.values?.[option];
      if (known && (isOwn || newValue(tokens, value, known) === undefined)) {
        const isOld = value ? tokens.slice(value.first, value.last + 1).some(({ kind, text }) => kind === "string" && Object.hasOwn(known, text.slice(1, -1))) : true;
        const isName = !value || (value.first === value.last && tokens[value.first].kind === "word");
        if (isOld || isName) add(sure, key, { text: advice[option] });
      }
      if (rule.wrap && Object.hasOwn(rule.wrap, option)) {
        const isDone = isShort ? isFunctionHere(option) : !value || isFunction(tokens, value) || (value.first === value.last && isFunctionHere(tokens[value.first].text));
        if (!isDone && (isOwn || isShort || !isText(tokens, value))) add(sure, key, { text: advice[option] });
      }
    }
  }
  for (const { source, names, kind, start } of imports) {
    if (kind !== "export") continue;
    for (const { name } of names ?? []) {
      const from = places?.get(source)?.get(name) ?? source;
      const rule = OPTIONS[from]?.[name];
      if (rule) calls.push({ line: lineOf(code, start), name, advice: adviceFor(rule), isHandedOn: true });
      if (SWAPPED[from]?.[name] !== undefined) sure.push({ line: lineOf(code, start), text: `${name}() takes its options before the content now, also where it is used from this file` });
    }
  }

  for (const { name, rule, i, open, args, isOwn } of readCalls(code, SWAPPED, places).calls) {
    if (open < 0) add(sure, i, { text: `${name}() takes its options before the content now, also where it is called under another name` });
    else {
      const order = orderOf(tokens, args, rule);
      if (order === "unknown" || (isOwn && order === "old")) add(sure, i, { text: `${name}() takes its options before the content now. Look which argument is which` });
    }
  }

  for (const { source, name, i, isOwn } of uses) if (LOOK_AT[source]?.[name] && !isOwn) add(sure, i, { text: LOOK_AT[source][name] });
  for (const { source, names, kind, start } of imports) for (const { name } of (kind === "export" && names) || []) {
    const text = LOOK_AT[places?.get(source)?.get(name) ?? source]?.[name];
    if (text) sure.push({ line: lineOf(code, start), text });
  }

  for (const { name, i, open } of readCalls(code, PLAIN, places).calls) {
    if (open < 0) continue;
    const text = `${name}() gives a plain value now, so take .value away`;
    const holder = tokens[i - 1]?.text === "=" ? tokens[i - 2] : undefined;
    if (holder?.text === "}") add(sure, i, { text });
    else if (holder?.kind === "word") tokens.forEach((token, k) => {
      if (token.kind === "word" && token.text === holder.text && tokens[k - 1]?.text !== "." && /^(\.|\?\.)$/.test(tokens[k + 1]?.text) && tokens[k + 2]?.text === "value") add(sure, k, { text });
    });
  }

  if (tokens.some(({ text }) => text === "endReason")) tokens.forEach(({ kind, text }, i) => {
    const old = kind === "string" && text.slice(1, -1);
    if (old && Object.hasOwn(END_REASONS, old)) add(sure, i, { text: `endReason "${old}" is "${END_REASONS[old]}" now` });
  });

  // Options right in a call of the framework are changed already, or have always meant something else.
  const known = new Set(uses.flatMap(({ last }) => {
    const open = callAt(tokens, tokens[last + 1]?.text === "." ? last + 2 : last);
    return open < 0 ? [] : readParts(tokens, open).map((arg) => objectIn(tokens, arg)).flatMap((at) => (at < 0 ? [] : readOptions(tokens, at).map(({ key }) => key)));
  }));
  tokens.forEach(({ kind, text }, i) => {
    const name = kind === "string" ? text.slice(1, -1) : text;
    if ((kind !== "word" && kind !== "string") || !ALL_OPTIONS.has(name) || known.has(i) || tokens[i - 1]?.text === ".") return;
    const isPair = kind === "word" ? isKey(code, tokens, i) : tokens[i + 1]?.text === ":" && /^[{,]$/.test(tokens[i - 1]?.text);
    if (!isPair) {
      if (kind !== "word" || !/^[{,]$/.test(tokens[i - 1]?.text) || !/^[,}]$/.test(tokens[i + 1]?.text)) return;
      const open = around(tokens, i);
      // const { pending } = blocker takes something out, and import { ... } has names.
      if (tokens[open]?.text !== "{" || /^(=|from)$/.test(tokens[tokens[open].pair + 1]?.text) || /^(import|export)$/.test(tokens[open - 1]?.text)) return;
    }
    const value = tokens[i + 2];
    if (OLD_VALUES.has(name) && value?.kind === "string" && !Object.hasOwn(OLD_VALUES.get(name), value.text.slice(1, -1))) return;
    if (name === "valueText" && isPair && value && isFunction(tokens, { first: i + 2, last: tokens.length - 1 })) return;
    add(keys, i, { name });
  });

  const holders = new Map();
  for (const { i, name } of uses) for (const rule of MEMBERS) {
    const holder = rule.from.includes(name) && holderOf(tokens, i);
    if (holder) holders.set(rule, (holders.get(rule) ?? new Set()).add(holder));
  }
  return { sure, calls, keys, holders, tokens, declared };
};

const plainNow = (member) => `${member} is a plain value now, and no State: without .value`;

/** Where members of such objects are used the old way. A name counts in its own file, and in others after a dot: `vm.messages.visible.value`. */
const memberNotes = (code, { tokens, holders }, all) => {
  const notes = [];
  tokens.forEach(({ kind, text }, i) => {
    if (kind !== "word") return;
    if (/^(State|MutableState)$/.test(tokens[i + 2]?.text) && isKey(code, tokens, i)) {
      for (const [rule] of all) if (rule.alone?.includes(text)) notes.push({ line: lineOf(code, tokens[i].start), text: plainNow(text) });
    }
    if (!/^(\.|\?\.)$/.test(tokens[i + 1]?.text)) return;
    const isMember = /^(\.|\?\.)$/.test(tokens[i - 1]?.text);
    for (const rule of MEMBERS) {
      const alone = all.has(rule) && rule.alone?.includes(text) ? text : undefined;
      // vm.live.isConnected.value, and `isConnected: State<boolean>` in a type that such an object has to fit.
      if (alone && isMember && tokens[i + 2]?.text === "value") notes.push({ line: lineOf(code, tokens[i].start), text: plainNow(alone) });
      const isHolder = holders.get(rule)?.has(text) || (isMember && all.get(rule)?.has(text)) || (text === "current" && isMember && rule.from.includes(tokens[i - 2]?.text));
      if (!isHolder) continue;
      const member = tokens[i + 2]?.text;
      const add = (what) => notes.push({ line: lineOf(code, tokens[i].start), text: what });
      if (rule.plain?.includes(member) && tokens[i + 3]?.text === "." && tokens[i + 4]?.text === "value") add(plainNow(member));
      if (rule.renamed && Object.hasOwn(rule.renamed, member)) add(`${text}.${member} is ${text}.${rule.renamed[member]} now`);
      if (rule.call !== member || tokens[i + 3]?.text !== "(") continue;
      const open = objectIn(tokens, { first: i + 4, last: tokens[i + 3].pair - 1 });
      if (open >= 0) for (const { name } of readOptions(tokens, open)) if (name !== undefined && Object.hasOwn(rule.option, name)) add(`${member}(): ${name} is ${rule.option[name]} now`);
    }
  });
  return notes;
};

/** What is left to do by hand in the files of a project: `{ file, code }` to `{ file, line, text }`. */
export const findLeftovers = (files, places) => {
  const read = files.map(({ file, code }) => ({ file, code, ...readLeftovers(code, places) }));
  const holders = new Map();
  for (const each of read) for (const [rule, names] of each.holders) holders.set(rule, new Set([...(holders.get(rule) ?? []), ...names]));
  const seen = new Set(read.flatMap(({ keys }) => keys.map(({ name }) => name)));
  /** Options that may reach a call from elsewhere: old name to the functions. */
  const reached = new Map();
  for (const { calls } of read) for (const { name, advice } of calls) for (const option of Object.keys(advice)) {
    if (seen.has(option)) reached.set(option, new Map([...(reached.get(option) ?? []), [name, advice[option]]]));
  }
  return read.flatMap(({ file, code, sure, calls, keys, ...own }) => {
    const notes = [...sure, ...memberNotes(code, own, holders)];
    for (const { line, name, advice, isHandedOn } of calls) {
      const left = Object.keys(advice).filter((option) => seen.has(option)).map((option) => advice[option]);
      if (left.length) notes.push({ line, text: `${name}() ${isHandedOn ? "is handed on from here" : "gets options from elsewhere"}: ${left.join(", ")}` });
    }
    for (const { line, name } of keys) for (const [advice, functions] of Map.groupBy(reached.get(name) ?? [], ([, text]) => text)) {
      notes.push({ line, text: `If this reaches ${functions.map(([each]) => `${each}()`).join(" or ")}: ${advice}` });
    }
    const unique = new Map(notes.map((note) => [`${note.line} ${note.text}`, note]));
    return [...unique.values()].map((note) => ({ file, ...note }));
  });
};
