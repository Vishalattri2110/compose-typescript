/** Red, green, blue, and alpha, one byte each, line by line. */
export interface Pixels { data: Uint8Array | Uint8ClampedArray; width: number; height: number }

/** More than any camera has. Room for the pixels is only taken when a picture says that it has fewer. */
export const MOST_PIXELS = 200_000_000;
export const checkSize = (width: number, height: number, most = MOST_PIXELS): void => {
  if (!width || !height) throw new Error("it does not say how large it is");
  if (width * height > most) throw new Error(`it is ${width} × ${height}, which is too large`);
};
