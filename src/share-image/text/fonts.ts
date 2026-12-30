import { createHash } from "node:crypto";
import { CannotDraw } from "../cannot-draw.ts";
import { DEFAULT_FONTS, DEFAULT_NAMES } from "../default-font/index.ts";
import { readFont, type Font, type FontFace } from "../font/font.ts";
import { split } from "../style/split.ts";
import { unquoted, type FontFaceRule } from "../style/rules.ts";
import type { Style } from "../style/cascade.ts";

/** A font file of the project. `family` is the name that the CSS uses, which may also be "sans-serif" or "system-ui". */
export interface ShareFont {
  family: string;
  /** The file, or a "data:" address, which `import font from "./inter.woff2?inline"` gives. */
  data: Uint8Array | string;
  /** 400, or "100 900". Default: what the file says */
  weight?: number | string;
  style?: "normal" | "italic";
  /** The letters it is for, such as "U+0000-00FF", when a font comes in several files. */
  unicodeRange?: string;
}
interface Loaded { family: string; from: number; to: number; isItalic: boolean; ranges: [number, number][]; face: FontFace }

const rangesOf = (text = ""): [number, number][] => text.split(",").filter((part) => part.trim()).map((range) => {
  const [from, to] = range.trim().replace(/^U\+/i, "").split("-");
  return [parseInt(from.replaceAll("?", "0"), 16), parseInt((to ?? from).replaceAll("?", "F"), 16)];
});
const weightsOf = (text: number | string | undefined, face: FontFace): [number, number] => {
  if (text === undefined || text === "") return [...face.weights];
  const [from, to = from] = String(text).split(/\s+/).map((word) => (word === "normal" ? 400 : word === "bold" ? 700 : Number(word)));
  return [from, to];
};

/** Reading a font takes longer than drawing with it, and a site has many cards with the same few. */
const opened = new Map<string, FontFace>();
const MOST_OPEN = 30;
const open = (data: Uint8Array, name: string): FontFace => {
  const key = createHash("sha1").update(data).digest("hex");
  const face = opened.get(key) ?? readFont(data, name);
  opened.delete(key);
  opened.set(key, face);
  if (opened.size > MOST_OPEN) opened.delete(opened.keys().next().value!);
  return face;
};

export class Fonts {
  private readonly all: Loaded[] = [];
  private readonly chosen = new Map<string, Loaded[]>();

  add({ family, data, weight, style, unicodeRange }: ShareFont & { data: Uint8Array }): void {
    const face = open(data, family);
    const [from, to] = weightsOf(weight, face);
    this.all.push({ family: family.toLowerCase(), from, to, isItalic: style ? style === "italic" : face.isItalic, ranges: rangesOf(unicodeRange), face });
  }
  addRule({ family, weight, style, ranges }: FontFaceRule, data: Uint8Array): void {
    this.add({ family, data, weight, style: style === "italic" ? "italic" : "normal", unicodeRange: ranges });
  }

  /** Only opened when a text needs it. */
  private usual(): Loaded[] {
    if (!this.all.some((one) => one.family === "")) {
      for (const font of DEFAULT_FONTS) this.add({ ...font, data: new Uint8Array(Buffer.from(String(font.data).slice(String(font.data).indexOf(",") + 1), "base64")) });
    }
    return this.all.filter((one) => one.family === "");
  }

  /** The files of one family that fit best, the way browsers choose them. */
  private filesOf(family: string, weight: number, isItalic: boolean): Loaded[] {
    const named = this.all.filter((one) => one.family === family);
    const own = named.length || !DEFAULT_NAMES.has(family) ? named : this.usual();
    if (!own.length) return [];
    const upright = own.filter((one) => one.isItalic === isItalic);
    // A browser would lean and thicken the letters by itself. Here that is an error, because it never looks as it was meant.
    if (!upright.length) throw new CannotDraw(`the font "${own === named ? family : ""}" has no ${isItalic ? "italic" : "upright"} file.`.replace('font ""', "font that is used without a file of the project"));
    const away = ({ from, to }: Loaded) => {
      if (from <= weight && weight <= to) return 0;
      const isPreferred = weight > 500 ? from > weight : to < weight;
      return Math.min(Math.abs(from - weight), Math.abs(to - weight)) + (isPreferred ? 0 : 1000);
    };
    const nearest = Math.min(...upright.map(away));
    const best = upright.filter((one) => away(one) === nearest);
    if (weight >= 600 && best[0].to < 600) throw new CannotDraw(`the font "${family}" has no bold file, and the weight ${weight} is asked for.`);
    return best;
  }

  /** The font for a letter, going through the names one after the other. */
  fontFor(code: number, style: Style, what: () => string): Font {
    // Without a theme, nobody has said a name.
    const names = style.get("font-family") || (this.all.find(({ family }) => family)?.family ?? "system-ui");
    const [weight, isItalic] = [Number(style.get("font-weight")), /^(italic|oblique)/.test(style.get("font-style"))];
    const key = `${names}|${weight}|${isItalic}`;
    if (!this.chosen.has(key)) this.chosen.set(key, split(names, ",").flatMap((name) => this.filesOf(unquoted(name).toLowerCase(), weight, isItalic)));
    const files = this.chosen.get(key)!;
    if (!files.length) {
      const known = [...new Set(this.all.map(({ family }) => family).filter(Boolean))].join(", ");
      throw new CannotDraw(`there is no font file for ${names || "the text"} (on ${what()}). ${known ? `There are files for ${known}.` : "Add the font files of the theme with files, or pass them in fonts."}`);
    }
    for (const { ranges, face, from, to } of files) {
      if (ranges.length && !ranges.some(([a, b]) => a <= code && code <= b)) continue;
      const font = face.at(Math.max(from, Math.min(to, weight)), style.fontSize);
      if (font.glyphOf(code)) return font;
    }
    throw new CannotDraw(`the font has no letter "${String.fromCodePoint(code)}" (U+${code.toString(16).toUpperCase().padStart(4, "0")}), on ${what()}.`);
  }
  /** For the height of a line, whatever is in it. */
  mainFont(style: Style, what: () => string): Font {
    try {
      return this.fontFor(32, style, what);
    } catch {
      return this.fontFor(65, style, what);
    }
  }
}
