import { OPTIONS, PLAIN, SWAPPED } from "./new-names.js";
import { applyEdits, objectIn } from "./read-code.js";
import { optionsOf, readCalls } from "./read-calls.js";

const textOf = (code, tokens, { first, last }) => code.slice(tokens[first].start, tokens[last].end);

/** The new name of an option, in the way the old one was written. */
const renameOption = (tokens, { key, isShort, name }, to) => {
  const { start, end, kind, text } = tokens[key];
  if (isShort) return { start, end, text: `${to}: ${name}` };
  return { start, end, text: kind === "string" ? text[0] + to + text[0] : to };
};

/** A function already, so there is nothing to put in front. */
export const isFunction = (tokens, { first, last }) => {
  let i = first;
  while (tokens[i].text === "(" && tokens[i].pair === last) [i, last] = [i + 1, last - 1];
  if (tokens[i].text === "async") i++;
  if (tokens[i].text === "function") return true;
  // With types: <T,>(value: T): string => ...
  if (tokens[i].text === "<") while (i < last && tokens[i].text !== "(") i++;
  if (tokens[i + 1]?.text === "=>") return true;
  if (tokens[i].text !== "(") return false;
  const { pair } = tokens[i];
  if (tokens[pair + 1]?.text === "=>") return pair < last;
  if (tokens[pair + 1]?.text !== ":") return false;
  for (let k = pair + 2; k <= last; k++) {
    if (tokens[k].text === "=>") return true;
    if (tokens[k].pair > k) k = tokens[k].pair;
  }
  return false;
};

/** Whether this is a text for sure: "40 %", `${value} %`, a + " %", and format(value), but not a name, which may be anything. */
export const isText = (tokens, value) => {
  if (isFunction(tokens, value)) return false;
  let hasText = false;
  for (let k = value.first; k <= value.last; k++) {
    const { kind, text, pair } = tokens[k];
    if (/^(undefined|null|&&|\?\.)$/.test(text)) return false;
    if (kind === "string" || kind === "template" || (text === "(" && k > value.first)) hasText = true;
    if (pair > k) k = pair;
  }
  return hasText;
};

/** What `values` says about the text of an option, or undefined. */
export const newValue = (tokens, value, known) => {
  if (!value || !known) return;
  const { kind, text } = tokens[value.first];
  const isAlone = value.first === value.last || /^(as|satisfies)$/.test(tokens[value.first + 1].text);
  if (kind === "string" && isAlone && Object.hasOwn(known, text.slice(1, -1))) return known[text.slice(1, -1)];
};

/** Options with a new name or another value, in the calls that have them right there. */
export const rewriteOptions = (code) => {
  const { tokens, calls } = readCalls(code, OPTIONS);
  const edits = [];
  const changes = new Set();
  const renameIn = (name, options, names) => {
    for (const option of options) {
      if (option.name === undefined || !Object.hasOwn(names, option.name)) continue;
      // With both, the person has been here before.
      if (options.some((other) => other.name === names[option.name])) continue;
      edits.push(renameOption(tokens, option, names[option.name]));
      changes.add(`${name}(): ${option.name} -> ${names[option.name]}`);
    }
  };
  for (const { name, rule, args, isOwn } of calls) {
    if (isOwn || !args[rule.at]) continue;
    const { options } = optionsOf(tokens, args[rule.at]);
    renameIn(name, options, rule.rename ?? {});
    for (const option of options) {
      const { value } = option;
      if (rule.inside && Object.hasOwn(rule.inside, option.name) && value && objectIn(tokens, value) >= 0) {
        renameIn(name, optionsOf(tokens, value).options, rule.inside[option.name]);
      }
      const to = newValue(tokens, value, rule.values?.[option.name]);
      if (to !== undefined) {
        const { start, end, text } = tokens[value.first];
        edits.push({ start, end, text: text[0] + to + text[0] });
        changes.add(`${name}(): ${option.name} ${text} -> ${text[0]}${to}${text[0]}`);
      }
      if (rule.wrap && Object.hasOwn(rule.wrap, option.name) && value && isText(tokens, value)) {
        edits.push({ start: tokens[value.first].start, end: tokens[value.first].start, text: "() => " });
        changes.add(`${name}(): ${option.name} is a function now`);
      }
    }
  }
  return { code: applyEdits(code, edits), changes: [...changes] };
};

/** `rememberToday().value` gives the value by itself now. */
export const rewritePlain = (code) => {
  const { tokens, calls } = readCalls(code, PLAIN);
  const edits = [];
  const changes = new Set();
  for (const { name, open, isOwn } of calls) {
    if (isOwn || open < 0) continue;
    const { pair } = tokens[open];
    if (tokens[pair + 1]?.text !== "." || tokens[pair + 2]?.text !== "value") continue;
    edits.push({ start: tokens[pair + 1].start, end: tokens[pair + 2].end, text: "" });
    changes.add(`${name}().value -> ${name}()`);
  }
  return { code: applyEdits(code, edits), changes: [...changes] };
};

/** "old" when the options come after the content, "new" when they come before it, and "unknown" when nobody can tell without a compiler. */
export const orderOf = (tokens, args, at) => {
  if (args.length !== at + 2) return "new";
  const [first, second] = [args[at], args[at + 1]];
  const [isOptions, isContent] = [(arg) => objectIn(tokens, arg) >= 0, (arg) => isFunction(tokens, arg)];
  if (isOptions(first) || isContent(second)) return "new";
  return isOptions(second) || isContent(first) ? "old" : "unknown";
};

/** The comment that belongs to the argument before it: on the same line, and with nothing but a comma or the end of the line behind it. */
const commentAfter = (code, comments, from, to) => {
  const found = comments.find(({ start }) => start >= from && start < to);
  if (!found || code.slice(from, found.end).includes("\n")) return null;
  return found.isLine || !code.slice(from, found.start).includes(",") || /^[ \t]*\n/.test(code.slice(found.end, to)) ? found : null;
};

/** Changes the place of two arguments that follow each other, each with its own comments. */
const swap = (code, tokens, comments, args, at, close) => {
  const [one, two] = [args[at], args[at + 1]];
  const plain = [
    { start: tokens[one.first].start, end: tokens[one.last].end, text: textOf(code, tokens, two) },
    { start: tokens[two.first].start, end: tokens[two.last].end, text: textOf(code, tokens, one) },
  ];
  const [oneEnd, twoStart, twoEnd] = [plain[0].end, plain[1].start, plain[1].end];
  const between = comments.filter(({ start }) => start >= oneEnd && start < twoStart);
  const [afterOne, afterTwo] = [commentAfter(code, comments, oneEnd, twoStart), commentAfter(code, comments, twoEnd, tokens[close].start)];
  // A comment to the end of the line needs a line of its own on the other side too.
  const hasLine = (from, to) => code.slice(from, to).includes("\n");
  const fits = (comment, from, to) => !comment?.isLine || hasLine(from, to);
  if (!fits(afterOne, twoEnd, tokens[close].start) || !fits(afterTwo, oneEnd, twoStart)) return plain;
  const before = (arg, from) => {
    const own = comments.find(({ start, end }) => start >= from && end <= tokens[arg.first].start);
    return own ? own.start : tokens[arg.first].start;
  };
  const oneFrom = before(one, tokens[one.first - 1].end);
  const twoFrom = before(two, afterOne ? afterOne.end : tokens[two.first - 1].end);
  const edits = [
    { start: oneFrom, end: oneEnd, text: code.slice(twoFrom, twoEnd) },
    { start: twoFrom, end: twoEnd, text: code.slice(oneFrom, oneEnd) },
  ];
  if (!afterOne && !afterTwo) return between.length || oneFrom < tokens[one.first].start ? edits : plain;
  const move = (comment, place, own) => {
    if (own && comment) edits.push({ start: own.start, end: own.end, text: code.slice(comment.start, comment.end) });
    else if (own) edits.push({ start: own.start - /[ \t]*$/.exec(code.slice(0, own.start))[0].length, end: own.end, text: "" });
    else edits.push({ start: place, end: place, text: ` ${code.slice(comment.start, comment.end)}` });
  };
  const comma = tokens[two.last + 1].text === "," ? tokens[two.last + 1].end : twoEnd;
  move(afterTwo, tokens[one.last + 1].end, afterOne);
  move(afterOne, comma, afterTwo);
  return edits;
};

/** Options before the content. One call may be in the content of another, so the innermost ones go first. */
export const rewriteOrder = (code) => {
  const changes = new Set();
  let result = code;
  for (;;) {
    const { tokens, comments, calls } = readCalls(result, SWAPPED);
    const old = calls.filter(({ rule, args, isOwn, open }) => !isOwn && open >= 0 && orderOf(tokens, args, rule) === "old");
    if (!old.length) return { code: result, changes: [...changes] };
    const innermost = old.filter(({ open }) => !old.some((other) => other.open > open && other.open < tokens[open].pair));
    for (const { name } of innermost) changes.add(`${name}(): the options come before the content`);
    result = applyEdits(result, innermost.flatMap(({ args, rule, open }) => swap(result, tokens, comments, args, rule, tokens[open].pair)));
  }
};
