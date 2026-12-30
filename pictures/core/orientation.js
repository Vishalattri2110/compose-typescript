/** Turns the pixels the way the camera was held. 1 to 8 as in EXIF. */
export const upright = ({ data, width, height }, orientation) => {
  if (!(orientation > 1 && orientation <= 8)) return { data, width, height };
  const isTurned = orientation > 4;
  const [w, h] = isTurned ? [height, width] : [width, height];
  const from = new Uint32Array(data.buffer, data.byteOffset, width * height);
  const to = new Uint32Array(w * h);
  const [flipX, flipY] = [[2, 3, 7, 8].includes(orientation), [3, 4, 6, 7].includes(orientation)];
  // For every new pixel, where it was. Turned ones go down a column of the stored picture.
  for (let y = 0, at = 0; y < h; y++) {
    for (let x = 0; x < w; x++, at++) {
      const [u, v] = isTurned ? [y, x] : [x, y];
      to[at] = from[(flipY ? height - 1 - v : v) * width + (flipX ? width - 1 - u : u)];
    }
  }
  return { data: new Uint8ClampedArray(to.buffer), width: w, height: h };
};
