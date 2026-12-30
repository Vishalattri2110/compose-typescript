import type { Pixels } from "./pixels.ts";

const orientationIn = (exif: Uint8Array): number => {
  const view = new DataView(exif.buffer, exif.byteOffset, exif.byteLength);
  if (exif.length < 20 || String.fromCharCode(...exif.subarray(0, 4)) !== "Exif") return 1;
  const little = exif[6] === 0x49;
  const start = 6 + view.getUint32(10, little);
  if (start + 2 > exif.length) return 1;
  for (let i = 0, at = start + 2; i < view.getUint16(start, little) && at + 12 <= exif.length; i++, at += 12) {
    if (view.getUint16(at, little) === 0x0112) return view.getUint16(at + 8, little);
  }
  return 1;
};
/** The way the camera was held. */
const upright = ({ data, width, height }: Pixels, orientation: number): Pixels => {
  if (orientation < 2 || orientation > 8) return { data, width, height };
  const isTurned = orientation > 4;
  const [w, h] = isTurned ? [height, width] : [width, height];
  const out = new Uint8Array(data.length);
  const [flipX, flipY] = [[2, 3, 7, 8].includes(orientation), [3, 4, 6, 7].includes(orientation)];
  for (let y = 0, to = 0; y < h; y++) {
    for (let x = 0; x < w; x++, to += 4) {
      const [u, v] = isTurned ? [y, x] : [x, y];
      const from = ((flipY ? height - 1 - v : v) * width + (flipX ? width - 1 - u : u)) * 4;
      out[to] = data[from];
      out[to + 1] = data[from + 1];
      out[to + 2] = data[from + 2];
      out[to + 3] = 255;
    }
  }
  return { data: out, width: w, height: h };
};

/** 1 to 8, from the metadata at the start of a JPEG. */
const orientationOf = (file: Uint8Array): number => {
  for (let at = 2; at + 4 <= file.length && file[at] === 0xff && file[at + 1] !== 0xda;) {
    const end = at + 2 + ((file[at + 2] << 8) | file[at + 3]);
    if (file[at + 1] === 0xe1 && end <= file.length) {
      const found = orientationIn(file.subarray(at + 4, end));
      if (found !== 1) return found;
    }
    at = end;
  }
  return 1;
};
export const uprightPhoto = (file: Uint8Array, pixels: Pixels): Pixels => upright(pixels, orientationOf(file));
