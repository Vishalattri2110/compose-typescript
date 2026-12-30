import { CannotDraw } from "../cannot-draw.ts";

/** Scripts whose letters change with their neighbors, or that go from right to left. Drawn one by one, they would be wrong. */
const SHAPED: [from: number, to: number, name: string][] = [
  [0x0300, 0x036f, "accents that are letters of their own"], [0x0590, 0x05ff, "Hebrew"], [0x0600, 0x08ff, "Arabic and Syriac"], [0x0900, 0x0dff, "the scripts of India"], [0x0e00, 0x0e7f, "Thai"], [0x0e80, 0x0eff, "Lao"],
  [0x0f00, 0x0fff, "Tibetan"], [0x1000, 0x109f, "Burmese"], [0x1700, 0x17ff, "Khmer and the scripts of the Philippines"], [0x1800, 0x18af, "Mongolian"], [0x1900, 0x1cff, "a script of South East Asia"],
  [0x202a, 0x202e, "signs for the direction of text"], [0x2066, 0x2069, "signs for the direction of text"], [0xa800, 0xabff, "a script of South or South East Asia"], [0xfb1d, 0xfdff, "Hebrew and Arabic"], [0xfe00, 0xfe0f, "emoji"], [0xfe70, 0xfeff, "Arabic"],
  [0x10800, 0x10fff, "a script from right to left"], [0x11000, 0x11fff, "a script of South Asia"], [0x1e800, 0x1eeff, "a script from right to left"], [0x1f000, 0x1faff, "emoji"], [0xe0000, 0xe01ef, "emoji"],
];

/** The text as it is drawn. What cannot be drawn is named here, before anything else happens. */
export const readableText = (text: string, what: () => string): string => {
  const whole = text.normalize("NFC");
  for (const letter of whole) {
    const code = letter.codePointAt(0)!;
    if (code < 0x0300) continue;
    const found = SHAPED.find(([from, to]) => from <= code && code <= to);
    if (found) throw new CannotDraw(`"${letter}" cannot be drawn, because ${found[2]} are not possible yet (on ${what()}).`);
  }
  return whole;
};

const isWide = (code: number) => (code >= 0x2e80 && code <= 0x9fff) || (code >= 0xac00 && code <= 0xd7af) || (code >= 0xf900 && code <= 0xfaff) || (code >= 0xff00 && code <= 0xffef) || (code >= 0x20000 && code <= 0x3ffff);
/** Never at the start of a line, and never at its end. */
const NOT_FIRST = "、。，．・：；？！゛゜ー）〕］｝〉》」』】々〻’”%‰℃)]}!?,.:;…‥ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮ";
const NOT_LAST = "（〔［｛〈《「『【‘“([{$£¥￥＄#";

/** Whether a line may end between these two letters that have no space between them. */
export const mayBreak = (before: string, after: string): boolean => {
  if (before === "\u200b" || before === "\u00ad") return true;
  if (before === "-" || before === "\u2010") return /[\p{L}]/u.test(after);
  if (before === "\u2013") return !/[\d\s]/.test(after);
  if (before === "\u2014" || after === "\u2014") return !"\u00a0\u2060".includes(after) && !"\u00a0\u2060".includes(before) && !NOT_FIRST.includes(after);
  if (before === "?" && /[\p{L}\d]/u.test(after)) return true;
  const [a, b] = [before.codePointAt(0)!, after.codePointAt(0)!];
  if (!isWide(a) && !isWide(b)) return false;
  return !NOT_FIRST.includes(after) && !NOT_LAST.includes(before) && !/[\u00a0\u2060]/.test(before + after);
};
