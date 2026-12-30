import { readdir, readFile, stat, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { findLeftovers } from "./find-leftovers.js";
import { readNewPlaces, VARIABLES } from "./new-places.js";
import { lineOf } from "./read-code.js";
import { rewriteOptions, rewriteOrder, rewritePlain } from "./rewrite-calls.js";
import { rewriteImports } from "./rewrite-imports.js";
import { rewriteNames, takeMarks } from "./rewrite-names.js";

const SKIPPED = /^(node_modules|dist(-.*)?|build|coverage|\..*)$/;
const CODE = /\.[cm]?[jt]sx?$/;
const STYLES = /\.(css|scss|less|html)$/;
const MARKDOWN = /\.mdx?$/;

const filesIn = async (dir) => {
  const found = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    // A link can lead to a file outside of the project.
    if (SKIPPED.test(entry.name) || entry.isSymbolicLink()) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...(await filesIn(path)));
    else if (CODE.test(entry.name) || STYLES.test(entry.name) || MARKDOWN.test(entry.name)) found.push(path);
  }
  return found.sort();
};

const VARIABLE = new RegExp(`(?:${[...VARIABLES.keys()].sort((a, b) => b.length - a.length).join("|")})(?![\\w-])`, "g");
const renameVariables = (code) => {
  const renamed = new Map();
  const result = code.replace(VARIABLE, (name) => {
    renamed.set(name, VARIABLES.get(name));
    return VARIABLES.get(name);
  });
  return { code: result, changes: [...renamed].map(([from, to]) => `${from} -> ${to}`) };
};

/** `theme: { light: ... }`, written right into createApp(). */
const OLD_THEME = /\btheme:\s*\{\s*(light|dark|fontFamily|headingFontFamily|shapes|motion)\s*:/g;

/** The steps from one version to the next, in their order. The later ones look for names where the first one has put them. */
const rewriteCode = (code, places) => {
  const imports = rewriteImports(code, places);
  const changes = [...imports.changes];
  let result = imports.code;
  for (const rewrite of [rewriteNames, rewriteOptions, rewritePlain, rewriteOrder]) {
    const step = rewrite(result);
    result = step.code;
    changes.push(...step.changes);
  }
  return { changes, ...takeMarks(result) };
};

/** Changes the text of one file. Gives back the new text, what changed, and what to look at in it. */
const rewriteFile = (name, text, places) => {
  let code = text;
  let notes = [];
  const changes = [];
  if (MARKDOWN.test(name)) {
    code = code.replace(/(^|\n)([ \t]*)(`{3,})(ts|tsx|typescript|js|jsx|javascript)\b([^\n]*\n)([\s\S]*?)(\n[ \t]*\3)/g, (whole, start, indent, fence, language, rest, body, end) => {
      const result = rewriteCode(body, places);
      changes.push(...result.changes);
      return start + indent + fence + language + rest + result.code + end;
    });
  } else if (CODE.test(name)) {
    const result = rewriteCode(code, places);
    changes.push(...result.changes);
    ({ code, notes } = result);
  }
  const renamed = renameVariables(code);
  return { code: renamed.code, changes: [...changes, ...renamed.changes], notes };
};

/** What a person has to do in these files: `{ file, line, text }`, together with what is `known` already. */
const notesFor = (files, places, known = []) => {
  const code = files.filter(({ file }) => CODE.test(file));
  const old = code.filter((each) => each.code.includes("compose-typescript")).flatMap(({ file, code: text }) => [
    ...rewriteImports(text, places).notes,
    ...[...text.matchAll(OLD_THEME)].map(({ index }) => ({
      line: lineOf(text, index), text: 'theme: composeUiTheme({ colors: { primary: { light, dark } }, fonts, corners, motion }) takes the place of { light, dark, ... }. It is in "compose-typescript/ui"',
    })),
  ].map((note) => ({ file, ...note })));
  const place = new Map(code.map(({ file }, i) => [file, i]));
  return [...old, ...known, ...findLeftovers(code, places)].sort((a, b) => place.get(a.file) - place.get(b.file) || a.line - b.line);
};

/** One file by itself. The lines of the notes are those of `text`. */
export const migrateText = (name, text, places = readNewPlaces()) => ({
  ...rewriteFile(name, text, places), notes: notesFor([{ file: name, code: text }], places).map(({ line, text: what }) => ({ line, text: what })),
});

/** Every file of a folder. With `write: false` nothing is changed. The lines of the notes are those of the files as they are afterwards. */
export const migrate = async (folder, { write = true } = {}) => {
  if (!(await stat(folder).catch(() => null))?.isDirectory()) throw new Error(`There is no folder ${folder}.`);
  const places = readNewPlaces();
  const changed = [];
  const files = [];
  const known = [];
  for (const path of await filesIn(folder)) {
    const text = await readFile(path, "utf8");
    const file = relative(process.cwd(), path) || path;
    files.push({ file, code: text });
    if (!text.includes("compose-typescript") && !text.includes("--k-")) continue;
    const { code, changes, notes } = rewriteFile(path, text, places);
    if (code === text) continue;
    changed.push({ file, changes });
    if (!write) continue;
    await writeFile(path, code);
    files.at(-1).code = code;
    known.push(...notes.map((note) => ({ file, ...note })));
  }
  // Another package may use the same words, so a folder without the framework has nothing to do.
  return { changed, notes: files.some(({ code }) => code.includes("compose-typescript")) ? notesFor(files, places, known) : [] };
};
