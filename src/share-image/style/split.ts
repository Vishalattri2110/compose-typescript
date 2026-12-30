/** Where a text in quotation marks or brackets that begins at `at` ends. */
const skip = (css: string, at: number): number => {
  const open = css[at];
  if (open === '"' || open === "'") {
    for (let i = at + 1; i < css.length; i++) {
      if (css[i] === "\\") i++;
      else if (css[i] === open) return i + 1;
    }
    return css.length;
  }
  const close = open === "(" ? ")" : open === "[" ? "]" : "}";
  for (let i = at + 1; i < css.length;) {
    if (css[i] === close) return i + 1;
    i = /["'([{]/.test(css[i]) ? skip(css, i) : i + 1;
  }
  return css.length;
};

/** Splits at a character, but not inside of brackets or texts. A space stands for any number of them. */
export const split = (css: string, at: string): string[] => {
  const parts: string[] = [];
  let start = 0;
  for (let i = 0; i < css.length;) {
    if (css[i] === at || (at === " " && /\s/.test(css[i]))) {
      parts.push(css.slice(start, i));
      start = ++i;
    } else i = /["'([{]/.test(css[i]) ? skip(css, i) : i + 1;
  }
  parts.push(css.slice(start));
  return at === " " ? parts.filter(Boolean) : parts.map((part) => part.trim());
};
/** The first of these characters that is not inside of brackets or texts, or -1. */
export const find = (css: string, characters: string, from = 0): number => {
  for (let i = from; i < css.length;) {
    if (characters.includes(css[i])) return i;
    i = /["'([{]/.test(css[i]) ? skip(css, i) : i + 1;
  }
  return -1;
};
/** Behind the bracket that belongs to the one at `at`. */
export const endOf = skip;

/** "rgb(1 2 3)" -> the name and what is inside. null for anything else. */
export const callOf = (css: string): { name: string; inside: string } | null => {
  const at = css.indexOf("(");
  if (at < 1 || !/^-?[a-z][\w-]*$/i.test(css.slice(0, at)) || skip(css, at) !== css.length) return null;
  return { name: css.slice(0, at).toLowerCase(), inside: css.slice(at + 1, -1).trim() };
};
