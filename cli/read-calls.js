import { objectIn, readOptions, readParts } from "./read-code.js";
import { callAt, readNames } from "./read-names.js";

/** What a table says about a name, also about a member of it, such as "Rules.async". */
const ruleFor = (table, tokens, { source, name, last }) => {
  const own = table[source];
  if (!own) return;
  if (Object.hasOwn(own, name)) return { name, rule: own[name], last };
  const member = tokens[last + 1]?.text === "." && tokens[last + 2]?.text;
  const path = `${name}.${member}`;
  if (member && Object.hasOwn(own, path)) return { name: path, rule: own[path], last: last + 2 };
};

/**
 * Every use of the functions of a table: `{ name, rule, i, open, args }`. `open` is -1 where the function is not called, for example when
 * it is handed to another one.
 */
export const readCalls = (code, table, places) => {
  const read = readNames(code, places);
  const { tokens, uses, isWhole } = read;
  const calls = [];
  if (isWhole) for (const use of uses) {
    const found = ruleFor(table, tokens, use);
    if (!found) continue;
    const open = callAt(tokens, found.last);
    calls.push({ ...found, i: use.i, isOwn: use.isOwn, open, args: open < 0 ? [] : readParts(tokens, open) });
  }
  return { ...read, calls };
};

/** The options that a call has right there. `isElsewhere` when some or all of them are made in another place. */
export const optionsOf = (tokens, arg) => {
  if (!arg) return { options: [], isElsewhere: false };
  const open = objectIn(tokens, arg);
  if (open < 0) return { options: [], isElsewhere: true };
  const options = readOptions(tokens, open);
  return { options, isElsewhere: options.some(({ name }) => name === undefined) };
};
