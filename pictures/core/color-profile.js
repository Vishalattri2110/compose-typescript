import { BYTES, STEPS, toLight } from "./srgb.js";

/** From the connection space of profiles (XYZ under D50) to the light of sRGB. */
const TO_SRGB = [[3.1338561, -1.6168667, -0.4906146], [-0.9787684, 1.9161415, 0.033454], [0.0719453, -0.2289914, 1.4052427]];

const text = (view, at) => String.fromCharCode(...[0, 1, 2, 3].map((i) => view.getUint8(at + i)));
const fixed = (view, at) => view.getInt32(at) / 65_536;

/** The five shapes of a "para" curve. */
const parametric = (kind, [g, a = 1, b = 0, c = 0, d = 0, e = 0, f = 0]) => (x) => {
  if (kind === 0) return x ** g;
  if (kind === 1) return x >= -b / a ? (a * x + b) ** g : 0;
  if (kind === 2) return x >= -b / a ? (a * x + b) ** g + c : c;
  return x >= d ? (a * x + b) ** g + (kind === 4 ? e : 0) : c * x + (kind === 4 ? f : 0);
};

const readCurve = (view, at) => {
  const kind = text(view, at);
  if (kind === "para") {
    const shape = view.getUint16(at + 8);
    if (shape > 4) return null;
    return parametric(shape, Array.from({ length: [1, 3, 4, 5, 7][shape] }, (_, i) => fixed(view, at + 12 + i * 4)));
  }
  if (kind !== "curv") return null;
  const count = view.getUint32(at + 8);
  if (count === 0) return (x) => x;
  if (count === 1) return (x) => x ** (view.getUint16(at + 12) / 256);
  if (count > 65_536) return null;
  return (x) => {
    const [low, part] = [Math.floor(x * (count - 1)), (x * (count - 1)) % 1];
    const valueOf = (i) => view.getUint16(at + 12 + Math.min(i, count - 1) * 2) / 65_535;
    return valueOf(low) * (1 - part) + valueOf(low + 1) * part;
  };
};

/** Profiles of cameras and screens: a curve for each color, and what the three colors are. null for those with tables, as printers have. */
const readProfile = (profile) => {
  try {
    const view = new DataView(profile.buffer, profile.byteOffset, profile.byteLength);
    const tags = Object.fromEntries(Array.from({ length: Math.min(view.getUint32(128), 100) }, (_, i) => [text(view, 132 + i * 12), view.getUint32(136 + i * 12)]));
    if (text(view, 16) !== "RGB " || text(view, 20) !== "XYZ ") return null;
    const curves = ["rTRC", "gTRC", "bTRC"].map((name) => tags[name] && readCurve(view, tags[name]));
    const colors = ["rXYZ", "gXYZ", "bXYZ"].map((name) => tags[name] && [8, 12, 16].map((by) => fixed(view, tags[name] + by)));
    return [...curves, ...colors].every(Boolean) ? { curves, colors } : null;
  } catch {
    return null;
  }
};

/**
 * Turns the colors of a camera or a wide screen into those of sRGB, in place, so the small file needs no profile and looks the same everywhere.
 * Colors that sRGB does not have become the nearest strong one. False when the profile is of a kind that is not known here.
 */
export const applyProfile = ({ data }, profile, gamma = null) => {
  const found = profile ? readProfile(profile) : gamma ? { curves: Array(3).fill((x) => x ** (1 / gamma)), colors: null } : undefined;
  if (found === undefined) return true;
  if (!found) return false;
  const { curves, colors } = found;
  const matrix = colors ? TO_SRGB.map((row) => colors.map((color) => row.reduce((sum, v, i) => sum + v * color[i], 0))) : [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const lights = curves.map((curve) => Float32Array.from({ length: 256 }, (_, i) => curve(i / 255)));
  // Most profiles say "sRGB" with a few digits less. Nothing to do then, and nothing lost by rounding.
  const isSame = matrix.every((row, i) => row.every((v, j) => Math.abs(v - (i === j ? 1 : 0)) < 0.004)) && lights.every((light) => light.every((v, i) => Math.abs(v - toLight(i / 255)) < 0.004));
  if (isSame) return true;
  const byteOf = (v) => BYTES[v <= 0 ? 0 : v >= 1 ? STEPS : (v * STEPS + 0.5) | 0];
  const [[a, b, c], [d, e, f], [g, h, i]] = matrix;
  for (let at = 0; at < data.length; at += 4) {
    const [r, s, t] = [lights[0][data[at]], lights[1][data[at + 1]], lights[2][data[at + 2]]];
    data[at] = byteOf(a * r + b * s + c * t);
    data[at + 1] = byteOf(d * r + e * s + f * t);
    data[at + 2] = byteOf(g * r + h * s + i * t);
  }
  return true;
};

/** Colors from everywhere, with 255 for alpha. */
const SAMPLES = [[255, 0, 0], [0, 255, 0], [0, 0, 255], [200, 120, 80], [40, 90, 160], [128, 128, 128], [250, 240, 10], [16, 16, 16]].flatMap((color) => [...color, 255]);
/** Whether a profile leaves colors as they are, which is what browsers write into every picture from a canvas. */
export const isPlainProfile = (profile) => {
  const data = Uint8ClampedArray.from(SAMPLES);
  applyProfile({ data }, profile);
  return data.every((v, i) => Math.abs(v - SAMPLES[i]) <= 2);
};
