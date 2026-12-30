/**
 * Whether the files in ./codecs are the ones that codecs/checksums.json names: `node scripts/checksums.mjs`. After a new build,
 * --take <folder> copies its files, packs them, and notes the new sums. The sums are of the unpacked Wasm, which is what a build gives, and of the packed file, which is what people get.
 */
import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { brotliCompressSync, brotliDecompressSync, constants } from "node:zlib";

const folder = join(import.meta.dirname, "../codecs");
const list = join(folder, "checksums.json");
const sumOf = (bytes) => createHash("sha256").update(bytes).digest("hex");

export const checksums = async () => {
  const names = (await readdir(folder)).filter((name) => /\.wasm(\.br)?$/.test(name)).sort();
  return Object.fromEntries(await Promise.all(names.map(async (name) => {
    const file = await readFile(join(folder, name));
    const wasm = name.endsWith(".br") ? brotliDecompressSync(file) : file;
    return [name.replace(".br", ""), { bytes: wasm.length, sha256: sumOf(wasm), ...(wasm !== file && { packed: name, packedBytes: file.length, packedSha256: sumOf(file) }) }];
  })));
};
export const listed = async () => JSON.parse(await readFile(list, "utf8"));

/** The one that visitors download stays as it is: a browser unpacks what a server has packed, and not a file that is packed already. */
const PLAIN = "webp-write";
const take = async (from) => {
  for (const name of ["avif-write", "jpeg-read", "jpeg-write", "webp-read", PLAIN]) {
    const wasm = await readFile(join(from, `${name}.wasm`));
    if (name === PLAIN) await writeFile(join(folder, `${name}.wasm`), wasm);
    else await writeFile(join(folder, `${name}.wasm.br`), brotliCompressSync(wasm, { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_LGWIN]: 24, [constants.BROTLI_PARAM_SIZE_HINT]: wasm.length } }));
  }
};

if (process.argv[1] === import.meta.filename) {
  const at = process.argv.indexOf("--take");
  if (at > 0) await take(process.argv[at + 1]);
  const found = await checksums();
  if (process.argv.includes("--take")) await writeFile(list, `${JSON.stringify(found, null, 2)}\n`);
  const known = await listed();
  for (const name of new Set([...Object.keys(found), ...Object.keys(known)])) {
    const isSame = JSON.stringify(found[name]) === JSON.stringify(known[name]);
    console.info(`${isSame ? "ok   " : "WRONG"} ${name}`);
    if (!isSame) process.exitCode = 1;
  }
}
