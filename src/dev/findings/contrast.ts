/** Text that is hard to read on its background, as WCAG 2 counts it. Only where the background is one plain color: for a picture, nobody can say. */
import type { Rule, Spotted } from "./page-audit.ts";

type Color = readonly [red: number, green: number, blue: number, alpha: number];

const LEAST = 4.5;
const LEAST_LARGE = 3;
/** Pixels. Bold letters count as large from the second one on. */
const LARGE = 24;
const LARGE_BOLD = 18.66;
/** Texts for which the page is measured in one go. */
const MAX_TEXTS = 300;

const known = new Map<string, Color | null>();
let pen: CanvasRenderingContext2D | null | undefined;
/** Colors come in many notations, and the browser knows how to read all of them. */
const readColor = (text: string): Color | null => {
  let color = known.get(text);
  if (color !== undefined) return color;
  const [, numbers] = /^rgba?\(([\d.,\s/]+)\)$/.exec(text) ?? [];
  if (numbers) {
    const [red, green, blue, alpha = 1] = numbers.split(/[\s,/]+/).filter(Boolean).map(Number);
    color = [red, green, blue, alpha];
  } else {
    if (pen === undefined) {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 1;
      pen = canvas.getContext("2d", { willReadFrequently: true });
    }
    color = null;
    if (pen) {
      pen.clearRect(0, 0, 1, 1);
      pen.fillStyle = "#010203";
      pen.fillStyle = text;
      if (pen.fillStyle !== "#010203") {
        pen.fillRect(0, 0, 1, 1);
        const [red, green, blue, alpha] = pen.getImageData(0, 0, 1, 1).data;
        color = [red, green, blue, alpha / 255];
      }
    }
  }
  known.set(text, color);
  return color;
};

const over = ([red, green, blue, alpha]: Color, below: Color): Color => {
  const mix = (a: number, b: number): number => a * alpha + b * (1 - alpha);
  return [mix(red, below[0]), mix(green, below[1]), mix(blue, below[2]), 1];
};
const luminance = ([red, green, blue]: Color): number => {
  const [r, g, b] = [red, green, blue].map((part) => (part / 255 <= 0.04045 ? part / 255 / 12.92 : ((part / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrastOf = (a: Color, b: Color): number => {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
};

/** What the browser paints where nothing else does. Null when that depends on the system. */
const canvasColor = (): Color | null => (/dark/.test(getComputedStyle(document.documentElement).colorScheme) ? null : [255, 255, 255, 1]);
const PAINTS = /^(img|video|canvas|iframe|picture|svg|object|embed)$/;
/** The color behind a point of an element, or null when it is not one plain color. */
const backgroundAt = (element: Element, x: number, y: number): Color | null => {
  const stack = document.elementsFromPoint(x, y);
  // Something else lies on top, or the page does not say what is there.
  if (!stack.includes(element) || !element.contains(stack[0])) return null;
  const layers: Color[] = [];
  for (const each of stack.slice(stack.indexOf(element))) {
    if (PAINTS.test(each.localName) || each.namespaceURI !== "http://www.w3.org/1999/xhtml") return null;
    const { backgroundImage, backgroundColor, opacity, filter, mixBlendMode } = getComputedStyle(each);
    if (backgroundImage !== "none" || opacity !== "1" || filter !== "none" || mixBlendMode !== "normal") return null;
    const color = readColor(backgroundColor);
    if (!color) return null;
    if (color[3]) layers.push(color);
    if (color[3] === 1) break;
  }
  const last = layers.at(-1);
  const base = last?.[3] === 1 ? layers.pop()! : canvasColor();
  return base && layers.reduceRight<Color>((below, color) => over(color, below), base);
};

/** Elements in the window that have text of their own. What is out of view is left out with everything in it. */
const textsInView = (): Element[] => {
  const found: Element[] = [];
  const visit = (element: Element): void => {
    if (found.length >= MAX_TEXTS) return;
    const { top, bottom, width, height } = element.getBoundingClientRect();
    if (height && (bottom < 0 || top > innerHeight)) return;
    // For screen readers only.
    if (width <= 1 && height <= 1 && getComputedStyle(element).position === "absolute") return;
    if ([...element.childNodes].some((child) => child.nodeType === Node.TEXT_NODE && child.textContent!.trim())) found.push(element);
    for (const child of element.children) visit(child);
  };
  visit(document.body);
  return found;
};
const isOff = (element: Element): boolean => element.closest('[disabled], [aria-disabled="true"], [aria-hidden="true"], [inert]') !== null || element.closest("label")?.control?.matches(":disabled") === true;
const isOneOf = (text: string): string => (text.length > 30 ? `${text.slice(0, 30)}…` : text);

export const findLowContrast: Rule = () => {
  if (typeof document.elementsFromPoint !== "function") return [];
  const range = document.createRange();
  return textsInView().flatMap((element): Spotted[] => {
    const { color, fontSize, fontWeight, visibility, textShadow, webkitTextFillColor } = getComputedStyle(element);
    if (visibility !== "visible" || textShadow !== "none" || (webkitTextFillColor && webkitTextFillColor !== color)) return [];
    const text = [...element.childNodes].find((child) => child.nodeType === Node.TEXT_NODE && child.textContent!.trim())!;
    range.selectNodeContents(text);
    const box = [...range.getClientRects()].find(({ width, height }) => width > 2 && height > 2);
    if (!box || isOff(element)) return [];
    const background = backgroundAt(element, box.left + Math.min(box.width / 2, 20), box.top + box.height / 2);
    const own = background && readColor(color);
    if (!own || !own[3]) return [];
    const size = parseFloat(fontSize);
    const least = size >= LARGE || (size >= LARGE_BOLD && Number(fontWeight) >= 700) ? LEAST_LARGE : LEAST;
    const contrast = contrastOf(over(own, background), background);
    // 4.499 is a matter of rounding.
    if (contrast >= least - 0.05) return [];
    const words = text.textContent!.replace(/\s+/g, " ").trim();
    return [{
      rule: "contrast", kind: "access", element,
      words: ({ name, inside }, count) =>
        `“${isOneOf(words)}”${count > 1 ? ` and ${count - 1} more` : ""} (${name}${inside ? ` in ${inside}` : ""}) ${count > 1 ? "are" : "is"} hard to read: the contrast is ${contrast.toFixed(1)}, and at least ${least} is needed.`,
      advice: "Take a darker or a lighter color for the text or for what is behind it, in light and in dark mode.",
    }];
  });
};
