const START = /[\p{ID_Start}$_]/u;
const WORD = /[\p{ID_Start}$_][\p{ID_Continue}$\u200c\u200d]*/uy;
const NUMBER = /\.?\d(?:[\w.]|(?<=[eE])[+-])*/y;
const SIGN = /=>|\.\.\.|\?\.(?!\d)|\?\?=?|&&=?|\|\|=?|\+\+|--|[=!]==?|<=|[+\-*/%&|^]=|[\s\S]/y;
/** After these words a slash begins a regular expression. */
const BEFORE_VALUE = new Set(["return", "typeof", "case", "in", "of", "delete", "void", "throw", "new", "do", "else", "instanceof", "await", "yield"]);
const CLOSING = { ")": "(", "]": "[", "}": "{" };

const at = (pattern, code, i) => {
  pattern.lastIndex = i;
  return pattern.exec(code)?.[0];
};

/** Where the text in quotes ends. One that is not closed on its line is none, such as an apostrophe between tags. */
const endOfString = (code, start) => {
  for (let i = start + 1; i < code.length && code[i] !== "\n"; i++) {
    if (code[i] === "\\") i++;
    else if (code[i] === code[start]) return i + 1;
  }
  return start + 1;
};

const endOfRegex = (code, start) => {
  let inClass = false;
  for (let i = start + 1; i < code.length && code[i] !== "\n"; i++) {
    if (code[i] === "\\") i++;
    else if (code[i] === "[") inClass = true;
    else if (code[i] === "]") inClass = false;
    else if (code[i] === "/" && !inClass) return i + 1 + (at(/[a-z]*/y, code, i + 1)?.length ?? 0);
  }
  return 0;
};

/** A slash there divides, or belongs to a tag such as `</b>`. */
const isAfterValue = (last, between) => {
  if (!last) return false;
  if (last.kind === "word") return !BEFORE_VALUE.has(last.text);
  if (last.kind === "template") return !last.text.endsWith("${");
  if (last.text === "}") return !between.includes("\n");
  return last.kind !== "sign" || /^(\)|\]|\+\+|--)$/.test(last.text) || (last.text === "<" && !between);
};

/** The next piece of a template: up to `${`, or to the end. */
const endOfTemplate = (code, start) => {
  for (let i = start; i < code.length; i++) {
    if (code[i] === "\\") i++;
    else if (code[i] === "`") return { end: i + 1, isLast: true };
    else if (code[i] === "$" && code[i + 1] === "{") return { end: i + 2, isLast: false };
  }
  return { end: code.length, isLast: true, isOpen: true };
};

/**
 * The words, signs, and texts of a file, without a parser: `{ kind, text, start, end }`. Brackets have `pair`, the index of the other one.
 * The pieces of a template are "template", and what is in `${}` is code. `isWhole` is false when brackets do not fit together, so nobody
 * should change anything by them.
 */
export const readCode = (code) => {
  const tokens = [];
  const comments = [];
  const open = [];
  let isWhole = true;
  const push = (kind, start, end) => tokens.push({ kind, text: code.slice(start, end), start, end }) - 1;
  const close = (index) => {
    const from = open.pop();
    tokens[index].pair = from;
    tokens[from].pair = index;
  };
  for (let i = 0; i < code.length;) {
    const c = code[i];
    if (/\s/.test(c)) { i++; continue; }
    if (code.startsWith("//", i) || (i === 0 && code.startsWith("#!"))) {
      const end = code.indexOf("\n", i) < 0 ? code.length : code.indexOf("\n", i);
      comments.push({ start: i, end, isLine: true });
      i = end;
      continue;
    }
    if (code.startsWith("/*", i)) {
      const end = code.indexOf("*/", i + 2) < 0 ? code.length : code.indexOf("*/", i + 2) + 2;
      comments.push({ start: i, end, isLine: false });
      i = end;
      continue;
    }
    const last = tokens.at(-1);
    if (c === '"' || c === "'") {
      const end = endOfString(code, i);
      push(end > i + 1 ? "string" : "sign", i, end);
    } else if (c === "`" || (c === "}" && tokens[open.at(-1)]?.kind === "template")) {
      const { end, isLast, isOpen } = endOfTemplate(code, i + 1);
      if (isOpen) isWhole = false;
      const index = push("template", i, end);
      if (c === "}" && isLast) close(index);
      else if (c === "`" && !isLast) open.push(index);
    } else if (START.test(String.fromCodePoint(code.codePointAt(i)))) push("word", i, i + at(WORD, code, i).length);
    else if (/\d/.test(c) || (c === "." && /\d/.test(code[i + 1] ?? ""))) push("number", i, i + at(NUMBER, code, i).length);
    else {
      const end = c === "/" && !isAfterValue(last, code.slice(last?.end, i)) ? endOfRegex(code, i) : 0;
      if (end) push("regex", i, end);
      else {
        const index = push("sign", i, i + at(SIGN, code, i).length);
        if ("([{".includes(c)) open.push(index);
        else if (CLOSING[c]) {
          if (tokens[open.at(-1)]?.text === CLOSING[c]) close(index);
          else isWhole = false;
        }
      }
    }
    i = tokens.at(-1).end;
  }
  return { code, tokens, comments, isWhole: isWhole && !open.length };
};

export const lineOf = (code, place) => code.slice(0, place).split("\n").length;

/** The index of the last token of what begins at `i`: the closing bracket, or `i` itself. */
const endOf = (tokens, i) => (tokens[i].pair > i ? tokens[i].pair : i);

const IN_TYPES = /^([,.|&?:;=()[\]{}-]|=>|\.\.\.)$/;
const AFTER_TYPES = /^([()\]},;:|&?.=]|=>|\?\.|&&|\|\||\?\?|[=!]==?)$/;
/** `<A, B>` after a name: the index of `>`, or -1 when the sign means "less than". The same rule as in TypeScript. */
export const endOfTypes = (tokens, i) => {
  if (tokens[i]?.text !== "<") return -1;
  let depth = 0;
  for (let k = i; k < tokens.length; k++) {
    const { kind, text } = tokens[k];
    if (text === "<" && kind === "sign") depth++;
    else if (text === ">" && kind === "sign") {
      if (--depth > 0) continue;
      const next = tokens[k + 1];
      return !next || next.kind === "template" || (next.kind === "sign" && AFTER_TYPES.test(next.text)) ? k : -1;
    } else if (kind === "sign" && !IN_TYPES.test(text)) return -1;
    k = endOf(tokens, k);
  }
  return -1;
};

/** What is between the commas of a pair of brackets, as `{ first, last }` in tokens. */
export const readParts = (tokens, open) => {
  const parts = [];
  const { pair } = tokens[open];
  let first = open + 1;
  for (let i = open + 1; i <= pair; i++) {
    if (i === pair || (tokens[i].text === "," && tokens[i].kind === "sign")) {
      if (i > first) parts.push({ first, last: i - 1 });
      first = i + 1;
      continue;
    }
    const types = tokens[i].kind === "sign" ? endOfTypes(tokens, i) : -1;
    i = types > 0 ? types : endOf(tokens, i);
  }
  return parts;
};

/** The options that are written right here: the index of `{`, also in `({ ... })` and `{ ... } as const`. -1 when they come from elsewhere. */
export const objectIn = (tokens, { first, last }) => {
  while (tokens[first].text === "(" && tokens[first].pair === last) [first, last] = [first + 1, last - 1];
  if (tokens[first]?.text !== "{" || tokens[first].kind !== "sign") return -1;
  const { pair } = tokens[first];
  return pair === last || /^(as|satisfies)$/.test(tokens[pair + 1].text) ? first : -1;
};

/** The options in an object: `{ name, key, colon, value }`. A name in brackets and `...rest` have no `name`. */
export const readOptions = (tokens, open) => readParts(tokens, open).map(({ first, last }) => {
  let key = first;
  while (key < last && /^(async|get|set|\*)$/.test(tokens[key].text) && /^(word|string)$/.test(tokens[key + 1].kind)) key++;
  const { kind, text } = tokens[key];
  if (kind !== "word" && kind !== "string") return { name: undefined, isRest: text === "...", key };
  const name = kind === "string" ? text.slice(1, -1) : text;
  const isPair = tokens[key + 1]?.text === ":" && key < last;
  return { name, key, isShort: key === last && kind === "word", value: isPair ? { first: key + 2, last } : undefined };
});

/** Puts texts in the place of others: `{ start, end, text }`, which must not overlap. */
export const applyEdits = (code, edits) => {
  let result = code;
  for (const { start, end, text } of [...edits].sort((a, b) => b.start - a.start || b.end - a.end)) result = result.slice(0, start) + text + result.slice(end);
  return result;
};
