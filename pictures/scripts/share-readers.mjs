/**
 * The readers for PNG and JPEG are written once, in src/share-image/picture. This package needs them as JavaScript and must not depend on the
 * framework, so it has a copy without the types. `node pictures/scripts/share-readers.mjs` makes it, and with --check only says whether it is up to date.
 */
import { readFile, writeFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import { join } from "node:path";

const from = join(import.meta.dirname, "../../src/share-image/picture");
const to = join(import.meta.dirname, "../core/shared");

export const readers = async () => Promise.all(["pixels", "png", "jpeg"].map(async (name) => {
  const code = stripTypeScriptTypes(await readFile(join(from, `${name}.ts`), "utf8"));
  // Where a type was, there are spaces now.
  const tidy = code.replace(/(\S) {2,}/g, "$1 ").replace(/ +([,;)])/g, "$1").replace(/\b(new \w+) \(/g, "$1(").replace(/, \}/g, " }").replace(/ +$/gm, "").replace(/^\s*import \{\s*\} from .*\n/gm, "").replace(/(from "\.\/\w+)\.ts"/g, '$1.js"').replace(/\n{3,}/g, "\n\n").trim();
  return { file: join(to, `${name}.js`), code: `// Made from src/share-image/picture/${name}.ts by scripts/share-readers.mjs. Change it there.\n${tidy}\n` };
}));

if (process.argv[1] === import.meta.filename) {
  for (const { file, code } of await readers()) {
    if (!process.argv.includes("--check")) await writeFile(file, code);
    else if ((await readFile(file, "utf8").catch(() => "")) !== code) {
      console.error(`${file} is not up to date. Run node pictures/scripts/share-readers.mjs.`);
      process.exitCode = 1;
    }
  }
}
