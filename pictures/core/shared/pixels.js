// Made from src/share-image/picture/pixels.ts by scripts/share-readers.mjs. Change it there.
/** Red, green, blue, and alpha, one byte each, line by line. */

/** More than any camera has. Room for the pixels is only taken when a picture says that it has fewer. */
export const MOST_PIXELS = 200_000_000;
export const checkSize = (width, height, most = MOST_PIXELS) => {
  if (!width || !height) throw new Error("it does not say how large it is");
  if (width * height > most) throw new Error(`it is ${width} × ${height}, which is too large`);
};
