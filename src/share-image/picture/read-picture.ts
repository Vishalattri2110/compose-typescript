import { readJpeg } from "./jpeg.ts";
import type { Pixels } from "./pixels.ts";
import { readPng } from "./packed-png.ts";
import { uprightPhoto } from "./upright.ts";

/** By its bytes, never by its name. */
export const readPicture = (file: Uint8Array): Pixels => {
  if (file[0] === 0xff && file[1] === 0xd8) return uprightPhoto(file, readJpeg(file));
  if (file[0] === 0x89 && file[1] === 0x50) return readPng(file);
  const start = String.fromCharCode(...file.subarray(0, 12));
  const kind = /^RIFF.{4}WEBP/s.test(start) ? "a WebP" : /ftypavi/.test(start) ? "an AVIF" : /^GIF8/.test(start) ? "a GIF" : /^\s*</.test(start) ? "an SVG" : "of an unknown kind";
  throw new Error(`it is ${kind}. A card can show PNG and JPEG`);
};
