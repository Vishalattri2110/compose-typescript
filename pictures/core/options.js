import { PictureError } from "./picture-error.js";

export const FORMATS = { avif: "image/avif", webp: "image/webp", jpeg: "image/jpeg", png: "image/png" };
/** Photos look equally good with each of these. The numbers of two formats do not mean the same, and those of other programs neither. */
export const QUALITY = { avif: 60, webp: 80, jpeg: 80 };

/** For files of strangers. One pixel takes 4 bytes once it is unpacked, however small the file is. */
export const LIMITS = { maxBytes: 20_000_000, maxPixels: 40_000_000, maxSide: 16_383 };

const isWhole = (value) => Number.isInteger(value) && value > 0;

/** `widths`, `formats`, and `quality` with their defaults, checked. */
export const readOptions = ({ widths, formats = ["webp"], quality } = {}) => {
  if (widths !== undefined && (!Array.isArray(widths) || !widths.length || !widths.every(isWhole))) throw new TypeError("widths has to be a list of whole numbers above 0.");
  if (!Array.isArray(formats) || !formats.length || !formats.every((format) => Object.hasOwn(FORMATS, format))) throw new TypeError(`formats has to be a list of ${Object.keys(FORMATS).map((f) => `"${f}"`).join(", ")}.`);
  const qualities = { ...QUALITY, ...(typeof quality === "number" ? Object.fromEntries(formats.map((format) => [format, quality])) : quality) };
  for (const value of Object.values(qualities)) if (!(value >= 1 && value <= 100)) throw new TypeError("quality has to be a number from 1 to 100.");
  return { widths, formats, quality: qualities };
};

/** Never larger than the original. That one is there when a wider one was asked for. */
export const sizesFor = ({ width, height }, widths = [width]) =>
  [...new Set(widths.map((wanted) => Math.min(wanted, width)))].sort((a, b) => a - b)
    .map((wanted) => ({ width: wanted, height: Math.max(1, Math.round((height * wanted) / width)) }));

export const checkSize = ({ width, height }, { maxPixels, maxSide }) => {
  if (!(width > 0 && height > 0)) throw new PictureError("broken", "The picture says that it has no size.");
  if (width > maxSide || height > maxSide) throw new PictureError("size", `The picture is ${width} × ${height}. No side may be longer than ${maxSide}.`);
  if (width * height > maxPixels) throw new PictureError("size", `The picture is ${width} × ${height}, which is more than ${Math.round(maxPixels / 1e6)} million pixels.`);
};
