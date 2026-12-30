const CLOSES: Record<string, string> = { "(": ")", "[": "]", "{": "}" };
const LINE_END = /[\n\r\f]/;

interface Reading {
  isSingle: boolean;
  /** Curly brackets that are not part of a text or an address. */
  hasBraces: boolean;
}
const NOT_SINGLE: Reading = { isSingle: false, hasBraces: false };

/** Behind the text that begins at `at`, or -1 when it does not end the way it should. */
const endOfText = (value: string, at: number): number => {
  for (let i = at + 1; i < value.length; i++) {
    if (value[i] === "\\") i++;
    else if (value[i] === value[at]) return i + 1;
    else if (LINE_END.test(value[i])) return -1;
  }
  return -1;
};
/** Behind an address without quotation marks, `url(/a.png)`. What does not belong into one makes browsers read on in another way. */
const endOfAddress = (value: string, at: number): number => {
  const end = value.indexOf(")", at);
  return end >= 0 && /^[^\s"'(\\\u0000-\u001f\u007f]*$/.test(value.slice(at, end).trim()) ? end + 1 : -1;
};

/** Goes through the value once from left to right, as a browser does. Anything cleverer can be led astray. */
const read = (value: string): Reading => {
  const open: string[] = [];
  let hasBraces = false;
  for (let i = 0; i < value.length;) {
    const c = value[i];
    if (c === '"' || c === "'") {
      i = endOfText(value, i);
      if (i < 0) return NOT_SINGLE;
    } else if (/[\w\-\\\u0080-\uffff]/.test(c)) {
      const start = i;
      while (i < value.length && /[\w\-\\\u0080-\uffff]/.test(value[i])) {
        if (value[i] === "\\" && (i + 1 >= value.length || LINE_END.test(value[i + 1]))) return NOT_SINGLE;
        i += value[i] === "\\" ? 2 : 1;
      }
      const word = value.slice(start, i);
      if (value[i] !== "(") continue;
      // "u\72l(" is another way to write "url(".
      if (word.includes("\\")) return NOT_SINGLE;
      if (word.toLowerCase() === "url" && !/^\(\s*["']/.test(value.slice(i, i + 200))) {
        i = endOfAddress(value, i + 1);
        if (i < 0) return NOT_SINGLE;
      }
    } else {
      if (c === "/" && value[i + 1] === "*") return NOT_SINGLE;
      if (c === ";" && !open.length) return NOT_SINGLE;
      if (c === "{" || c === "}") hasBraces = true;
      if (CLOSES[c]) open.push(CLOSES[c]);
      else if (/[)\]}]/.test(c) && open.pop() !== c) return NOT_SINGLE;
      i++;
    }
  }
  return { isSingle: !open.length, hasBraces };
};

/**
 * Whether this is the value of one declaration and nothing more. Colors and pictures may come from people, and "red; position: fixed"
 * would otherwise bring a second one along. Browsers check this themselves for inline styles, but text for a style sheet or HTML has no such check.
 */
export const isSingleValue = (value: string): boolean => !/[;"'()[\]{}\\]|\/\*/.test(value) || read(value).isSingle;

/** "<" could end the style element of a page. In CSS this is another way to write it. */
export const escapeCss = (text: string): string => text.replace(/</g, "\\3c ");

/** For values that end up in a style sheet as they are, such as those of a theme. */
export const checkedValue = (name: string, value: string): string => {
  const { isSingle, hasBraces } = read(value);
  if (!isSingle || hasBraces) throw new Error(`Invalid CSS value for ${name}: ${value}`);
  return escapeCss(value);
};
