import { resize } from "./resize.js";

const SIDE = 16;
/** Of 255, on average. Two sizes of one photo are about 1 apart, and two photos 30 and more. */
const MOST = 8;

/** Whether two files show the same thing in different sizes. Somebody could send a harmless small one together with another large one. */
export const isSamePicture = (one, other) => {
  const [a, b] = [one, other].map((pixels) => resize(pixels, { width: SIDE, height: SIDE }).data);
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]);
  return sum / a.length < MOST;
};
