import { CannotDraw } from "../cannot-draw.ts";
import { NAMED_COLORS } from "./named-colors.ts";
import { numberOf, type Units } from "./numbers.ts";
import { callOf, split } from "./split.ts";

/** Red, green, blue, and alpha from 0 to 1, in the numbers of sRGB. Colors outside of it go beyond, until they are painted. */
export type Color = readonly [number, number, number, number];
type Three = [number, number, number];
export const CLEAR: Color = [0, 0, 0, 0];

const PLAIN: Units = { em: 16, lh: 16, width: 0, height: 0 };
const each = (values: readonly number[], change: (v: number) => number): Three => values.slice(0, 3).map(change) as Three;

const toLight = (v: number) => (Math.abs(v) <= 0.04045 ? v / 12.92 : Math.sign(v) * ((Math.abs(v) + 0.055) / 1.055) ** 2.4);
const fromLight = (v: number) => (Math.abs(v) <= 0.0031308 ? v * 12.92 : Math.sign(v) * (1.055 * Math.abs(v) ** (1 / 2.4) - 0.055));
const times = (matrix: number[][], [a, b, c]: readonly number[]): Three => matrix.map(([x, y, z]) => x * a + y * b + z * c) as Three;

/** https://bottosson.github.io/posts/oklab, public domain */
const toOklab = (light: Three): Three => {
  const lms = times([[0.4122214708, 0.5363325363, 0.0514459929], [0.2119034982, 0.6806995451, 0.1073969566], [0.0883024619, 0.2817188376, 0.6299787005]], light).map(Math.cbrt);
  return times([[0.2104542553, 0.793617785, -0.0040720468], [1.9779984951, -2.428592205, 0.4505937099], [0.0259040371, 0.7827717662, -0.808675766]], lms);
};
const fromOklab = (lab: Three): Three => {
  const lms = times([[1, 0.3963377774, 0.2158037573], [1, -0.1055613458, -0.0638541728], [1, -0.0894841775, -1.291485548]], lab).map((v) => v ** 3);
  return times([[4.0767416621, -3.3077115913, 0.2309699292], [-1.2684380046, 2.6097574011, -0.3413193965], [-0.0041960863, -0.7034186147, 1.707614701]], lms);
};
const TO_XYZ = [[0.4123907993, 0.3575843394, 0.1804807884], [0.2126390059, 0.7151686788, 0.0721923154], [0.0193308187, 0.1191947798, 0.9505321522]];
const FROM_XYZ = [[3.2409699419, -1.5373831776, -0.4986107603], [-0.9692436363, 1.8759675015, 0.0415550574], [0.0556300797, -0.2039769589, 1.0569715142]];
const FROM_P3 = [[1.2249401763, -0.2249401763, 0], [-0.0420569547, 1.0420569547, 0], [-0.0196375546, -0.0786360456, 1.0982736002]];

const toPolar = ([l, a, b]: Three): Three => [l, Math.hypot(a, b), ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360];
const fromPolar = ([l, c, h]: Three): Three => [l, c * Math.cos((h * Math.PI) / 180), c * Math.sin((h * Math.PI) / 180)];

interface Space { names: [string, string, string]; /** What 100% is of each. */ whole: Three; from: (rgb: Three) => Three; to: (own: Three) => Three }
const LIGHT: Space = { names: ["r", "g", "b"], whole: [1, 1, 1], from: (rgb) => each(rgb, toLight), to: (own) => each(own, fromLight) };
const XYZ: Space = { names: ["x", "y", "z"], whole: [1, 1, 1], from: (rgb) => times(TO_XYZ, each(rgb, toLight)), to: (own) => each(times(FROM_XYZ, own), fromLight) };
const SPACES: Record<string, Space> = {
  srgb: { names: ["r", "g", "b"], whole: [1, 1, 1], from: (rgb) => rgb, to: (own) => own },
  "srgb-linear": LIGHT, xyz: XYZ, "xyz-d65": XYZ,
  oklab: { names: ["l", "a", "b"], whole: [1, 0.4, 0.4], from: (rgb) => toOklab(each(rgb, toLight)), to: (own) => each(fromOklab(own), fromLight) },
  oklch: { names: ["l", "c", "h"], whole: [1, 0.4, 360], from: (rgb) => toPolar(toOklab(each(rgb, toLight))), to: (own) => each(fromOklab(fromPolar(own)), fromLight) },
  "display-p3": { names: ["r", "g", "b"], whole: [1, 1, 1], from: () => { throw new CannotDraw("a color cannot be made from another one in display-p3."); }, to: (own) => each(times(FROM_P3, each(own, toLight)), fromLight) },
};
const fromHsl = ([h, s, l]: Three): Three => {
  const at = (n: number) => { const k = (n + h / 30) % 12; return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  return [at(0), at(8), at(4)];
};

export interface ColorContext { current: Color; mode: "light" | "dark" }

const alphaOf = (text: string | undefined, names?: Record<string, number>): number => (text === undefined ? 1 : Math.max(0, Math.min(1, numberOf(text, { ...PLAIN, base: 1, names }) ?? 1)));

const mixed = (inside: string, context: ColorContext): Color => {
  const [method, ...given] = split(inside, ",");
  const [, name, how] = /^in\s+([\w-]+)(?:\s+(.*))?$/.exec(method) ?? [];
  const space = SPACES[name];
  if (!space || given.length !== 2 || (how && how !== "shorter hue")) throw new CannotDraw(`color-mix(${inside}) is not known.`);
  const parts = given.map((one) => {
    const words = split(one, " ");
    const at = words.findIndex((word) => /%$/.test(word) || /^calc\(/.test(word));
    const share = at < 0 ? null : numberOf(words[at], { ...PLAIN, base: 1 });
    return { share, color: readColor(words.filter((_, i) => i !== at).join(" "), context) };
  });
  let [a, b] = [parts[0].share, parts[1].share];
  if (a === null && b === null) [a, b] = [0.5, 0.5];
  a ??= 1 - b!;
  b ??= 1 - a;
  const sum = a + b;
  if (!sum) throw new CannotDraw(`color-mix(${inside}) has nothing in it.`);
  const [p, q] = [a / sum, b / sum];
  const [one, two] = parts.map(({ color }) => ({ alpha: color[3], own: space.from([color[0], color[1], color[2]]) }));
  const alpha = one.alpha * p + two.alpha * q;
  if (!alpha) return CLEAR;
  if (name === "oklch") {
    // A gray has no hue of its own and takes the one of the other color, and so does nothing at all.
    if (one.own[1] < 4e-6 || !one.alpha) one.own[2] = two.own[2];
    if (two.own[1] < 4e-6 || !two.alpha) two.own[2] = one.own[2];
    const turn = two.own[2] - one.own[2];
    if (turn > 180) one.own[2] += 360;
    else if (turn < -180) two.own[2] += 360;
  }
  const own = space.names.map((part, i) => (part === "h" ? one.own[i] * p + two.own[i] * q : (one.own[i] * one.alpha * p + two.own[i] * two.alpha * q) / alpha)) as Three;
  return [...space.to(own), alpha * Math.min(1, sum)];
};

/** The channels of rgb(), oklch(), and the like, with commas or without, and maybe made from another color. */
const channels = (name: string, inside: string, context: ColorContext): Color => {
  let [body, alpha] = split(inside, "/");
  let words = split(body, ",").flatMap((part) => split(part, " "));
  let space = name === "color" ? "" : name === "rgba" ? "rgb" : name === "hsla" ? "hsl" : name;
  let from: Color | null = null;
  if (words[0] === "from") {
    from = readColor(words[1], context);
    words = words.slice(2);
  }
  if (name === "color") space = words.shift() ?? "";
  if (words.length === 4 && !alpha) alpha = words.pop()!;
  if (words.length !== 3) throw new CannotDraw(`the color ${name}(${inside}) is not known.`);
  if (space === "hsl" && !from) {
    const [h, s, l] = words.map((word, i) => (word === "none" ? 0 : numberOf(word, { ...PLAIN, base: i ? 100 : 360 }) ?? 0));
    return [...fromHsl([((h % 360) + 360) % 360, s / 100, l / 100]), alphaOf(alpha)];
  }
  const isBytes = space === "rgb";
  const own = SPACES[isBytes ? "srgb" : space];
  if (!own) throw new CannotDraw(`the color ${name}(${inside}) is not known.`);
  const scale = isBytes ? 255 : 1;
  const names = from ? Object.fromEntries([...own.from([from[0], from[1], from[2]]).map((v, i) => [own.names[i], v * scale]), ["alpha", from[3]]]) : undefined;
  const values = words.map((word, i) => (word === "none" ? 0 : (numberOf(word, { ...PLAIN, base: own.whole[i] * scale, names }) ?? 0) / scale)) as Three;
  if (space.startsWith("okl")) values[0] = Math.max(0, Math.min(1, values[0]));
  if (space === "oklch") values[1] = Math.max(0, values[1]);
  return [...own.to(values), alpha === undefined && from ? from[3] : alphaOf(alpha, names)];
};

/** Any color that a theme or a modifier can say. One that is not known is an error, and never black. */
export const readColor = (text: string, context: ColorContext): Color => {
  const word = text.trim();
  const name = word.toLowerCase();
  if (name === "currentcolor") return context.current;
  if (name === "transparent") return CLEAR;
  if (Object.hasOwn(NAMED_COLORS, name)) return readColor(`#${NAMED_COLORS[name]}`, context);
  if (name === "canvas" || name === "field") return context.mode === "dark" ? [0.071, 0.071, 0.071, 1] : [1, 1, 1, 1];
  if (name === "canvastext" || name === "fieldtext") return context.mode === "dark" ? [1, 1, 1, 1] : [0, 0, 0, 1];
  const hex = /^#([\da-f]{3,8})$/.exec(name)?.[1];
  if (hex && hex.length !== 5 && hex.length !== 7) {
    const long = hex.length < 6 ? [...hex].map((c) => c + c).join("") : hex;
    const [r, g, b, a = 255] = long.match(/../g)!.map((pair) => parseInt(pair, 16));
    return [r / 255, g / 255, b / 255, a / 255];
  }
  const call = callOf(word);
  if (call?.name === "light-dark") {
    const pair = split(call.inside, ",");
    if (pair.length === 2) return readColor(pair[context.mode === "dark" ? 1 : 0], context);
  }
  if (call?.name === "color-mix") return mixed(call.inside, context);
  if (call && ["rgb", "rgba", "hsl", "hsla", "oklch", "oklab", "color"].includes(call.name)) return channels(call.name, call.inside, context);
  throw new CannotDraw(`the color ${word} is not known.`);
};

/** For gradients, which can go through another space than that of the screen. */
export const throughSpace = (name: string): Pick<Space, "from" | "to"> | null => (name === "srgb" ? null : SPACES[name] && name !== "oklch" ? SPACES[name] : (() => { throw new CannotDraw(`a gradient "in ${name}" is not possible. Use "in oklab".`); })());
