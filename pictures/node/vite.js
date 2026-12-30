import { availableParallelism } from "node:os";
import { readOptions } from "../core/options.js";
import { createPool } from "./pool.js";

/**
 * For `pictures` of the Vite plugin: `composeTs({ pictures: picturesForBuild() })`. Files of the project may be larger than those of strangers. A
 * photo is unpacked once for all of its sizes.
 */
export const picturesForBuild = ({ quality, threads = availableParallelism(), ...options } = {}) => {
  const { quality: qualities } = readOptions({ quality, formats: ["avif", "webp"] });
  const pool = createPool({ threads, maxMemory: 2_147_483_648, idleMs: 2_000 });
  const { signal } = new AbortController();
  const limits = { maxBytes: 200_000_000, maxPixels: 200_000_000 };
  /** By the bytes of the file, which the plugin hands over again for every size. */
  const opened = new WeakMap();

  // The plugin keeps what was made under this name. Another quality is another picture.
  const encode = Object.assign(async ({ content, width, height, format }) => {
    if (!opened.has(content)) opened.set(content, pool.run({ kind: "open", bytes: new Uint8Array(content), limits }, signal));
    const { bytes } = await pool.run({ kind: "write", pixels: await opened.get(content), output: { width, height, format, quality: qualities[format] } }, signal);
    return bytes;
  }, { toString: () => `compose-typescript-pictures 2 ${JSON.stringify(qualities)}`, atOnce: threads + 1 });
  return { encode, ...options };
};
