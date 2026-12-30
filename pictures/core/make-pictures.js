import { applyProfile } from "./color-profile.js";
import { checkSize, FORMATS, LIMITS, readOptions, sizesFor } from "./options.js";
import { upright } from "./orientation.js";
import { PictureError } from "./picture-error.js";
import { readPng, writePng } from "./png.js";
import { readFile } from "./read-file.js";
import { resize } from "./resize.js";

export const checkBytes = (bytes, maxBytes) => {
  if (bytes.byteLength > maxBytes) throw new PictureError("size", `The file has ${(bytes.byteLength / 1e6).toFixed(1)} MB. No more than ${(maxBytes / 1e6).toFixed(1)} MB are allowed.`);
};

/** From a file to upright pixels with the colors of sRGB. What it says about its size is checked first, and again once it is unpacked. */
export const openPicture = async (bytes, codecs, limits = {}) => {
  const allowed = { ...LIMITS, ...limits };
  checkBytes(bytes, allowed.maxBytes);
  const info = readFile(bytes);
  checkSize(info, allowed);
  const read = info.type === "png" ? await readPng(bytes) : { pixels: await codecs.read(info.type, bytes, allowed), profile: info.profile };
  const { data, width, height } = read.pixels;
  if (width !== info.width || height !== info.height) throw new PictureError("broken", "The picture has another size than it says.");
  const pixels = { data, width, height };
  applyProfile(pixels, read.profile, read.gamma);
  return upright(pixels, info.orientation);
};

/** One file from pixels that are open already. */
export const writePicture = async (pixels, { width, height, format, quality }, codecs) => {
  const small = resize(pixels, { width, height });
  const bytes = format === "png" ? await writePng(small) : await codecs.write(format, format === "jpeg" ? onWhite(small) : small, { quality });
  return { width, height, format, type: FORMATS[format], bytes };
};

/** A JPEG has no transparent pixels, and what is behind them is mostly black. */
const onWhite = ({ data, width, height }) => {
  const out = new Uint8ClampedArray(data);
  for (let i = 0; i < out.length; i += 4) {
    const alpha = out[i + 3];
    if (alpha === 255) continue;
    for (let c = 0; c < 3; c++) out[i + c] = (out[i + c] * alpha + 255 * (255 - alpha)) / 255;
    out[i + 3] = 255;
  }
  return { data: out, width, height };
};

/** Every size in every format, one after the other, without a thread. For hosts that have none. */
export const makePicturesHere = async (bytes, options, codecs) => {
  const { widths, formats, quality } = readOptions(options);
  const pixels = await openPicture(bytes, codecs, options);
  const made = [];
  for (const size of sizesFor(pixels, widths)) for (const format of formats) made.push(await writePicture(pixels, { ...size, format, quality: quality[format] }, codecs));
  return made;
};
