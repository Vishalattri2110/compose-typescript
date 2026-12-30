import { deflate, inflateSync } from "node:zlib";
import { promisify } from "node:util";
import type { Pixels } from "./pixels.ts";
import { openPng, startPng } from "./png.ts";

const pack = promisify(deflate);

export const readPng = (file: Uint8Array): Pixels => {
  const { packed, size, finish } = openPng(file);
  // It stops with an error where more comes out than the picture can have.
  return finish(inflateSync(Buffer.concat(packed), { maxOutputLength: size + 1024 }));
};
/** Packing is most of the work, and happens in another thread. */
export const writePng = async (pixels: Pixels): Promise<Uint8Array> => {
  const { lines, finish } = startPng(pixels);
  return finish(new Uint8Array(await pack(lines, { level: 9 })));
};
