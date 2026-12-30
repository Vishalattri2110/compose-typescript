/** Light adds up, and the numbers in a picture do not: they are spread the way the eye sees. */
export const toLight = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const fromLight = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

export const LIGHT = Float32Array.from({ length: 256 }, (_, i) => toLight(i / 255));
/** Fine enough that every one of the 256 steps is met exactly, also the dark ones. */
export const STEPS = 65_535;
export const BYTES = Uint8Array.from({ length: STEPS + 1 }, (_, i) => Math.round(fromLight(i / STEPS) * 255));
