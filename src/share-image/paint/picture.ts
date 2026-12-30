import type { Pixels } from "../picture/pixels.ts";
import type { Color } from "../style/colors.ts";
import type { Paint } from "./canvas.ts";
import type { Rect } from "./path.ts";

/** Which old pixels make a new one. When a picture gets smaller, each counts the less the farther away it is. */
const weightsFor = (from: number, start: number, size: number, to: number): { first: Int32Array; weights: Float32Array; count: number } => {
  const scale = size / to;
  const reach = Math.max(1, scale);
  const count = Math.min(from, Math.ceil(reach) * 2 + 1);
  const first = new Int32Array(to);
  const weights = new Float32Array(to * count);
  for (let i = 0; i < to; i++) {
    const middle = start + (i + 0.5) * scale - 0.5;
    const begin = Math.max(0, Math.min(from - count, Math.ceil(middle - reach)));
    first[i] = begin;
    let sum = 0;
    for (let k = 0; k < count; k++) sum += weights[i * count + k] = Math.max(0, 1 - Math.abs(begin + k - middle) / reach);
    if (!sum) weights[i * count + (middle < 0 ? 0 : count - 1)] = sum = 1;
    for (let k = 0; k < count; k++) weights[i * count + k] /= sum;
  }
  return { first, weights, count };
};

/** Part of a picture, as large as it is shown. `rect` has whole pixels. */
export const scaled = ({ data, width, height }: Pixels, part: Rect, rect: Rect): Paint => {
  const [w, h] = [rect.width, rect.height];
  const across = weightsFor(width, part.x, part.width, w);
  const down = weightsFor(height, part.y, part.height, h);
  const middle = new Float32Array(w * height * 4);
  const [top, bottom] = [Math.max(0, Math.min(...down.first)), Math.min(height, Math.max(...down.first) + down.count)];
  for (let y = top; y < bottom; y++) {
    for (let x = 0; x < w; x++) {
      let [r, g, b, a] = [0, 0, 0, 0];
      for (let k = 0; k < across.count; k++) {
        const weight = across.weights[x * across.count + k];
        const at = (y * width + across.first[x] + k) * 4;
        const alpha = (data[at + 3] / 255) * weight;
        r += data[at] * alpha;
        g += data[at + 1] * alpha;
        b += data[at + 2] * alpha;
        a += alpha;
      }
      middle.set([r, g, b, a], (y * w + x) * 4);
    }
  }
  const out = new Float32Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let k = 0; k < down.count; k++) {
      const weight = down.weights[y * down.count + k];
      if (!weight) continue;
      const from = (down.first[y] + k) * w * 4;
      for (let i = 0; i < w * 4; i++) out[y * w * 4 + i] += middle[from + i] * weight;
    }
  }
  return (x, y): Color => {
    const at = ((y - rect.y) * w + x - rect.x) * 4;
    const alpha = out[at + 3];
    return alpha ? [out[at] / alpha / 255, out[at + 1] / alpha / 255, out[at + 2] / alpha / 255, alpha] : [0, 0, 0, 0];
  };
};
