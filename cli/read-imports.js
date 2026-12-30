import { readCode } from "./read-code.js";

const STATEMENT = /(import|export)(\s+type)?\s*(\*(?:\s*as\s+[\w$]+)?|\{[^{}]*\})\s*from\s*(["'])(compose-typescript(?:\/[\w./-]+)?)\4;?/y;
/** import("..."), vi.mock("..."), and the like, which give all names at once. `import("...").Name` in a type names one. */
const WHOLE = /(["'])(compose-typescript(?:\/[\w./-]+)?)\1(?=\s*[,)])(?:\s*\)\s*\.\s*([A-Z][\w$]*))?/y;
const BEFORE_WHOLE = /\b(import|require|[mM]ock|importActual|importOriginal)\s*\(\s*$/;

/** "A", "type A", and "A as B", each with the comments before it. `local` is what the file calls it. */
const readNames = (body) => {
  const { tokens } = readCode(body);
  const names = [];
  let start = 0;
  for (const end of [...tokens.filter(({ text }) => text === ",").map((comma) => comma.start), body.length]) {
    const words = tokens.filter((token) => token.kind === "word" && token.start >= start && token.start < end).map(({ text }) => text);
    const [name, as, local = name] = words[0] === "type" && words.length > 1 && words[1] !== "as" ? words.slice(1) : words;
    if (name) names.push({ text: body.slice(start, end).trim(), name, local: as ? local : name });
    start = end + 1;
  }
  return names;
};

/**
 * The imports from the framework in a file: `{ start, end, kind, isType, names, all, source, quote, text }`. `names` is null for "* as", and
 * `all` is its name then.
 */
export const readImports = (code, { tokens } = readCode(code)) => {
  const imports = [];
  const whole = [];
  let end = 0;
  for (const [i, { kind, text: word, start }] of tokens.entries()) {
    if (start < end) continue;
    if (kind === "word" && (word === "import" || word === "export") && tokens[i - 1]?.text !== ".") {
      STATEMENT.lastIndex = start;
      const found = STATEMENT.exec(code);
      if (found) {
        const [text, kind, type, what, quote, source] = found;
        end = start + text.length;
        imports.push({
          start, end, kind, isType: Boolean(type), names: what[0] === "{" ? readNames(what.slice(1, -1)) : null, all: /^\*\s*as\s+(.*)$/.exec(what)?.[1], source, quote, text,
        });
      }
    } else if (kind === "string") {
      WHOLE.lastIndex = start;
      const found = WHOLE.exec(code);
      if (found && BEFORE_WHOLE.test(code.slice(Math.max(0, start - 30), start))) whole.push({ start, source: found[2], quote: found[1], name: found[3] });
    }
  }
  return { imports, whole };
};
