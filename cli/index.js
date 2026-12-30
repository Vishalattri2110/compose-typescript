#!/usr/bin/env node
import { migrate } from "./migrate.js";

const HELP = `Usage: npx compose-typescript migrate [folder] [--check]

  Changes an app from 0.1, 0.2, or 0.3 to the names of 1.0: imports, options, the order of arguments, and CSS variables.
  Only calls of what is imported from compose-typescript are changed. Prints what it changed, and what is left to do by hand.

  folder    Where to look, including the folders inside. Default: this folder
  --check   Only says what would change, and ends with an error if that is anything
  --help    Shows this

  Commit your work first. "git diff" shows what it did then, and "git restore ." takes it back.
`;

const HELPS = ["help", "--help", "-h"];
const [command, ...rest] = process.argv.slice(2);
const isHelp = command === undefined || HELPS.includes(command) || (command === "migrate" && rest.some((option) => option !== "help" && HELPS.includes(option)));
const unknown = rest.find((option) => option.startsWith("-") && option !== "--check");
if (isHelp) console.log(HELP);
else if (command !== "migrate" || unknown) {
  console.error(unknown ? `There is no option ${unknown}.\n` : `There is no command ${command}.\n`);
  console.log(HELP);
  process.exitCode = 1;
} else {
  const isCheck = rest.includes("--check");
  try {
    const { changed, notes } = await migrate(rest.find((option) => !option.startsWith("-")) ?? ".", { write: !isCheck });
    for (const { file, changes } of changed) console.log(`${file}\n${changes.map((change) => `  ${change}`).join("\n")}`);
    if (notes.length) console.log(`\nTo do by hand:\n${notes.map(({ file, line, text }) => `  ${file}:${line}  ${text}`).join("\n")}`);
    const files = `${changed.length} ${changed.length === 1 ? "file" : "files"}`;
    console.log(changed.length ? `\n${files} ${isCheck ? "would change" : "changed"}.` : notes.length ? "" : "Nothing to change.");
    if (changed.length && !isCheck) console.log('Look at it with "git diff". "git restore ." takes back everything since your last commit.');
    if (isCheck && (changed.length || notes.length)) process.exitCode = 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
