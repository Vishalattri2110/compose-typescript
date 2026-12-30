import { BYTES, LIGHT, STEPS } from "./srgb.js";

const LOBES = 3;
const lanczos = (x) => {
  if (x === 0) return 1;
  if (Math.abs(x) >= LOBES) return 0;
  const p = Math.PI * x;
  return (LOBES * Math.sin(p) * Math.sin(p / LOBES)) / (p * p);
};

/** Which old pixels make a new one, and how much each counts. */
const weightsFor = (from, to) => {
  const scale = from / to;
  const reach = LOBES * Math.max(1, scale);
  const count = Math.min(from, Math.ceil(reach) * 2 + 1);
  const starts = new Int32Array(to);
  const weights = new Float32Array(to * count);
  for (let i = 0; i < to; i++) {
    const middle = (i + 0.5) * scale - 0.5;
    const start = Math.max(0, Math.min(from - count, Math.ceil(middle - reach)));
    starts[i] = start;
    let sum = 0;
    for (let k = 0; k < count; k++) sum += weights[i * count + k] = lanczos((start + k - middle) / Math.max(1, scale));
    for (let k = 0; k < count; k++) weights[i * count + k] /= sum;
  }
  return { starts, weights, count };
};

const isOpaque = (data) => {
  for (let i = 3; i < data.length; i += 4) if (data[i] < 255) return false;
  return true;
};

/** One line of the old picture as light, as wide as the new one. A function of its own with nothing from outside, which is twice as fast. */
const squeeze = (data, from, width, n, line, { starts, weights, count }, lines, to, w) => {
  if (n === 3) {
    for (let x = 0, i = from, j = 0; x < width; x++, i += 4, j += 3) {
      line[j] = LIGHT[data[i]];
      line[j + 1] = LIGHT[data[i + 1]];
      line[j + 2] = LIGHT[data[i + 2]];
    }
  } else {
    for (let x = 0, i = from, j = 0; x < width; x++, i += 4, j += 4) {
      const alpha = data[i + 3] / 255;
      line[j] = LIGHT[data[i]] * alpha;
      line[j + 1] = LIGHT[data[i + 1]] * alpha;
      line[j + 2] = LIGHT[data[i + 2]] * alpha;
      line[j + 3] = alpha;
    }
  }
  for (let x = 0; x < w; x++, to += n) {
    let r = 0;
    let g = 0;
    let b = 0;
    let a = 0;
    let at = starts[x] * n;
    for (let k = x * count, end = k + count; k < end; k++, at += n) {
      const weight = weights[k];
      r += line[at] * weight;
      g += line[at + 1] * weight;
      b += line[at + 2] * weight;
      if (n === 4) a += line[at + 3] * weight;
    }
    lines[to] = r;
    lines[to + 1] = g;
    lines[to + 2] = b;
    if (n === 4) lines[to + 3] = a;
  }
};
const addLine = (sum, lines, from, weight) => {
  for (let i = 0; i < sum.length; i++) sum[i] += lines[from + i] * weight;
};
const byteOf = (v) => BYTES[v <= 0 ? 0 : v >= 1 ? STEPS : (v * STEPS + 0.5) | 0];
const finish = (sum, n, out, to, w) => {
  for (let x = 0, i = 0; x < w; x++, i += n, to += 4) {
    const alpha = n === 4 ? Math.min(1, sum[i + 3]) : 1;
    if (alpha <= 0) continue;
    out[to] = byteOf(sum[i] / alpha);
    out[to + 1] = byteOf(sum[i + 1] / alpha);
    out[to + 2] = byteOf(sum[i + 2] / alpha);
    out[to + 3] = Math.round(alpha * 255);
  }
};

/**
 * Smaller, with the light of the pixels added up and not their numbers, or thin bright lines would become too dark. Colors count as much as they
 * are opaque, so what is hidden behind transparent pixels does not bleed into the edges.
 */
export const resize = ({ data, width, height }, { width: w, height: h }) => {
  if (w === width && h === height) return { data, width, height };
  const n = isOpaque(data) ? 3 : 4;
  const across = weightsFor(width, w);
  const down = weightsFor(height, h);
  // Only as many lines as one new line needs are kept, so a large photo does not take four times its room as numbers with a point.
  const lines = new Float32Array(down.count * w * n);
  const line = new Float32Array(width * n);
  const sum = new Float32Array(w * n);
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0, done = 0; y < h; y++) {
    const start = down.starts[y];
    for (; done < start + down.count; done++) squeeze(data, done * width * 4, width, n, line, across, lines, (done % down.count) * w * n, w);
    sum.fill(0);
    for (let k = 0; k < down.count; k++) {
      const weight = down.weights[y * down.count + k];
      if (weight) addLine(sum, lines, ((start + k) % down.count) * w * n, weight);
    }
    finish(sum, n, out, y * w * 4, w);
  }
  return { data: out, width: w, height: h };
};
