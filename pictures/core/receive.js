import { cleanWebp } from "./clean-webp.js";
import { isPlainProfile } from "./color-profile.js";
import { FORMATS, readOptions, sizesFor } from "./options.js";
import { PictureError } from "./picture-error.js";
import { readFile } from "./read-file.js";

const MOST_FILES = 20;
/** Far above any WebP of a sensible quality. A heavier one is made again instead. */
const mostBytes = ({ width, height }) => 20_000 + width * height * 0.6;

/**
 * What came from a browser: the original, or the files that the browser made from it. Nothing about them is believed. Made ones are taken only
 * when they are WebP, have the sizes that were asked for, can be unpacked, and all show the same thing. Whatever else is in them is cut off.
 * `make`, `open`, and `compare` do the work wherever this runs.
 */
export const receive = async (files, options, { make, open, compare }) => {
  if (!files.length) throw new PictureError("type", "There is no picture.");
  if (files.length > MOST_FILES) throw new PictureError("size", "These are too many files for one picture.");
  const { widths, formats } = readOptions(options);
  const infos = files.map(readFile);
  const largest = infos.reduce((best, info, i) => (info.width > infos[best].width ? i : best), 0);
  const fromServer = async () => (await make(files[largest])).map((made) => ({ ...made, madeIn: "server" }));

  const wanted = sizesFor(infos[largest], widths);
  const isMade = formats.length === 1 && formats[0] === "webp" && infos.every(({ type, orientation }) => type === "webp" && orientation === 1);
  const isAsked = files.length === wanted.length && wanted.every(({ width }) => infos.some((info) => info.width === width));
  if (!isMade || !isAsked) {
    if (files.length === 1) return fromServer();
    throw new PictureError("type", "These are not the pictures that were asked for.");
  }
  // A single picture may as well be an original that is a WebP already. Then it can be heavy, or have other colors.
  if (infos.some((info, i) => (info.profile && !isPlainProfile(info.profile)) || files[i].byteLength > mostBytes(info))) return fromServer();

  const cleaned = files.map(cleanWebp);
  const opened = [];
  for (const file of cleaned) opened.push(await open(file));
  for (const [i, pixels] of opened.entries()) {
    const { width, height } = wanted.find((size) => size.width === infos[i].width);
    if (Math.abs(pixels.height - height) > 1 || pixels.width !== width) throw new PictureError("type", "One of the pictures has another shape than the others.");
    if (i !== largest && !(await compare(opened[largest], pixels))) throw new PictureError("type", "The pictures do not show the same thing.");
  }
  return cleaned.map((bytes, i) => ({ width: infos[i].width, height: infos[i].height, format: "webp", type: FORMATS.webp, bytes, madeIn: "browser" })).sort((a, b) => a.width - b.width);
};
