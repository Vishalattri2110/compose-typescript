import type { Shape } from "./path.ts";

/** How much of every pixel is covered, from 0 to 1, in a part of the picture. */
export interface Mask { x: number; y: number; width: number; height: number; data: Float32Array }

/**
 * The exact area that a shape covers of every pixel, which is what makes edges smooth. Every line adds what lies to its right, and a sum along
 * each row turns that into areas. https://github.com/raphlinus/font-rs explains the idea.
 */
export const maskOf = (shape: Shape, limit: { width: number; height: number }, isEvenOdd = false): Mask | null => {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const line of shape) {
    for (let i = 0; i < line.length; i += 2) {
      left = Math.min(left, line[i]);
      right = Math.max(right, line[i]);
      top = Math.min(top, line[i + 1]);
      bottom = Math.max(bottom, line[i + 1]);
    }
  }
  const x = Math.max(0, Math.floor(left));
  const y = Math.max(0, Math.floor(top));
  const width = Math.min(limit.width, Math.ceil(right)) - x;
  const height = Math.min(limit.height, Math.ceil(bottom)) - y;
  if (!(width > 0 && height > 0)) return null;
  const stride = width + 2;
  const sums = new Float32Array(stride * height);

  const add = (x0: number, y0: number, x1: number, y1: number): void => {
    if (y0 === y1) return;
    const direction = y0 < y1 ? 1 : -1;
    if (direction < 0) [x0, y0, x1, y1] = [x1, y1, x0, y0];
    if (y1 <= 0 || y0 >= height) return;
    const slope = (x1 - x0) / (y1 - y0);
    let at = y0 < 0 ? x0 - y0 * slope : x0;
    for (let row = Math.max(0, Math.floor(y0)); row < Math.min(height, Math.ceil(y1)); row++) {
      const tall = Math.min(row + 1, y1) - Math.max(row, y0);
      const next = at + slope * tall;
      const amount = direction * tall;
      // Beyond the sides a line counts as if it stood on them.
      const a = Math.max(0, Math.min(width, Math.min(at, next)));
      const b = Math.max(0, Math.min(width, Math.max(at, next)));
      const first = Math.floor(a);
      const last = Math.ceil(b);
      const start = row * stride;
      if (last <= first + 1) {
        const middle = (a + b) / 2 - first;
        sums[start + first] += amount * (1 - middle);
        sums[start + first + 1] += amount * middle;
      } else {
        const step = 1 / (b - a);
        const beginning = 1 - (a - first);
        const area = 0.5 * step * beginning * beginning;
        const ending = b - last + 1;
        const rest = 0.5 * step * ending * ending;
        sums[start + first] += amount * area;
        if (last === first + 2) sums[start + first + 1] += amount * (1 - area - rest);
        else {
          const second = step * (1.5 - (a - first));
          sums[start + first + 1] += amount * (second - area);
          for (let i = first + 2; i < last - 1; i++) sums[start + i] += amount * step;
          const before = second + (last - first - 3) * step;
          sums[start + last - 1] += amount * (1 - before - rest);
        }
        sums[start + last] += amount * rest;
      }
      at = next;
    }
  };
  for (const line of shape) {
    for (let i = 0; i < line.length; i += 2) {
      const j = (i + 2) % line.length;
      add(line[i] - x, line[i + 1] - y, line[j] - x, line[j + 1] - y);
    }
  }
  const data = new Float32Array(width * height);
  for (let row = 0; row < height; row++) {
    let sum = 0;
    for (let i = 0; i < width; i++) {
      sum += sums[row * stride + i];
      const area = Math.abs(sum);
      data[row * width + i] = isEvenOdd ? 1 - Math.abs((area % 2) - 1) : Math.min(1, area);
    }
  }
  return { x, y, width, height, data };
};

/** Two shapes at once: only where both are. */
export const both = (one: Mask, other: Mask): Mask | null => {
  const x = Math.max(one.x, other.x);
  const y = Math.max(one.y, other.y);
  const width = Math.min(one.x + one.width, other.x + other.width) - x;
  const height = Math.min(one.y + one.height, other.y + other.height) - y;
  if (width <= 0 || height <= 0) return null;
  const data = new Float32Array(width * height);
  for (let row = 0; row < height; row++) {
    const [a, b] = [(row + y - one.y) * one.width + x - one.x, (row + y - other.y) * other.width + x - other.x];
    for (let i = 0; i < width; i++) data[row * width + i] = one.data[a + i] * other.data[b + i];
  }
  return { x, y, width, height, data };
};

/** Softens a mask that has room for it on every side. `sigma` is half of what CSS calls the blur. */
export const blur = ({ x, y, width, height, data }: Mask, sigma: number): Mask => {
  const reach = Math.ceil(sigma * 3);
  const weights = Float32Array.from({ length: reach * 2 + 1 }, (_, i) => Math.exp(-((i - reach) ** 2) / (2 * sigma * sigma)));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const pass = (from: Float32Array, count: number, length: number, step: number, next: number): Float32Array => {
    const to = new Float32Array(from.length);
    for (let line = 0; line < count; line++) {
      for (let i = 0; i < length; i++) {
        let sum = 0;
        for (let k = Math.max(-reach, -i); k <= Math.min(reach, length - 1 - i); k++) sum += from[line * next + (i + k) * step] * weights[k + reach];
        to[line * next + i * step] = sum / total;
      }
    }
    return to;
  };
  return { x, y, width, height, data: pass(pass(data, height, width, 1, width), width, height, width, 1) };
};

/** Takes a shape out of another. */
export const cut = (mask: Mask, hole: Mask): void => {
  for (let row = 0; row < mask.height; row++) {
    const v = row + mask.y - hole.y;
    if (v < 0 || v >= hole.height) continue;
    for (let i = 0; i < mask.width; i++) {
      const u = i + mask.x - hole.x;
      if (u >= 0 && u < hole.width) mask.data[row * mask.width + i] *= 1 - hole.data[v * hole.width + u];
    }
  }
};
