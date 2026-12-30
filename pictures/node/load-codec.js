import { readFile } from "node:fs/promises";
import { promisify } from "node:util";
import { brotliDecompress } from "node:zlib";

const unpack = promisify(brotliDecompress);
const read = (file) => readFile(new URL(`../codecs/${file}`, import.meta.url));

export const loadCodec = async (name) => WebAssembly.compile(name === "webp-write" ? await read("webp-write.wasm") : await unpack(await read(`${name}.wasm.br`)));
