/** Pictures that are larger than their place, that make the page jump, or that nobody sees yet. */
import type { Rule, Spotted } from "./page-audit.ts";

/** Twice as wide and twice as high as needed. Less than that is normal for one file that is shown in windows of all sizes. */
const TOO_LARGE = 4;
const LEAST_BYTES = 60_000;
/** For a picture whose size in bytes the browser does not tell. */
const BYTES_PER_PIXEL = 0.25;
/** Heights of the window from the top. Nearer than that, waiting for the scroll would show an empty place. */
const FAR_BELOW = 3;
/** Milliseconds for a kilobyte, at 10 megabits per second. */
const MS_PER_KB = 0.8;

const size = (bytes: number): string => (bytes >= 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : `${Math.round(bytes / 1000)} KB`);
const sum = (all: readonly Spotted[]): number => all.reduce((total, { bytes = 0 }) => total + bytes, 0);
const pictures = (count: number, one: string, many: string): string => (count === 1 ? `A picture ${one}` : `${count} pictures ${many}`);
const at = ({ inside, name }: { inside: string | null; name: string }): string => ` (${name}${inside ? ` in ${inside}` : ""})`;

const bytesOf = (picture: HTMLImageElement): number => {
  const [entry] = performance.getEntriesByName(picture.currentSrc, "resource") as PerformanceResourceTiming[];
  return entry?.encodedBodySize || picture.naturalWidth * picture.naturalHeight * BYTES_PER_PIXEL;
};
/** True when nothing but the picture itself says how high it is. Undefined in browsers that do not tell. */
const hasNoHeight = (picture: HTMLImageElement): boolean | undefined => {
  if (picture.hasAttribute("width") && picture.hasAttribute("height")) return false;
  const styles = (picture as { computedStyleMap?: () => { get(name: string): { toString(): string } | undefined } }).computedStyleMap?.();
  if (!styles) return undefined;
  const value = (name: string): string => styles.get(name)?.toString() ?? "auto";
  return value("height") === "auto" && value("aspect-ratio") === "auto" && !/absolute|fixed/.test(value("position"));
};

export const findPictures: Rule = ({ elements }) => {
  const found: Spotted[] = [];
  for (const picture of elements) {
    if (!(picture instanceof HTMLImageElement)) continue;
    const box = picture.getBoundingClientRect();
    if (hasNoHeight(picture)) {
      found.push({
        rule: "picture-size", kind: "waste", element: picture,
        words: (call, count) => `${pictures(count, "has", "have")} no size, so the page jumps when ${count === 1 ? "it arrives" : "they arrive"}${at(call)}.`,
        advice: "Give it width and height, or an aspect ratio. The browser then keeps the place free.",
      });
    }
    if (!picture.complete || !picture.naturalWidth || !box.width || !box.height) continue;
    // A drawing has no size of its own, and one that is written into the page is there already.
    if (/^data:|^blob:|\.svg(\?|#|$)/i.test(picture.currentSrc)) continue;
    const bytes = bytesOf(picture);
    if (picture.loading !== "lazy" && box.top + scrollY > FAR_BELOW * innerHeight) {
      found.push({
        rule: "picture-lazy", kind: "waste", element: picture, bytes, cost: (bytes / 1000) * MS_PER_KB, price: (all) => size(sum(all)),
        words: (call, count) => `${pictures(count, "is", "are")} loaded with the page, although ${count === 1 ? "it is" : "they are"} far below${at(call)}.`,
        advice: 'Set loading: "lazy". The browser then loads it when somebody gets near.',
      });
    }
    // Somebody else has a finer screen than this one, and the picture is for them too.
    const fine = Math.max(2, devicePixelRatio);
    const [wide, high] = [box.width * fine, box.height * fine];
    // With object-fit: cover, one side is cut off, and the other decides.
    const factor = Math.min(picture.naturalWidth / wide, picture.naturalHeight / high) ** 2;
    if (factor < TOO_LARGE || bytes < LEAST_BYTES) continue;
    const spare = bytes * (1 - 1 / factor);
    const { naturalWidth, naturalHeight } = picture;
    found.push({
      rule: "picture-large", kind: "waste", element: picture, bytes: spare, cost: (spare / 1000) * MS_PER_KB, price: (all) => `${size(sum(all))} too much`,
      words: (call, count) => `${pictures(count, "is", "are")} much larger than ${count === 1 ? "its place" : "their places"}${at(call)}: ${naturalWidth} × ${naturalHeight} for ${Math.round(wide)} × ${Math.round(high)} pixels.`,
      advice: "Save a smaller one, or give Image() several with srcSet and sizes.",
    });
  }
  return found;
};
