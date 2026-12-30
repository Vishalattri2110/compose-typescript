/*
 * A text that is still arriving ends anywhere, such as after "**bo" or "[the guide](https://exa". Shown as it is, marks would appear and go away again
 * with every other piece. So what may be the beginning of a mark waits until it is clear what it is. When the text is complete nothing waits.
 */

/** Nothing but signs: the next letter decides whether "text\n-" gets a list or becomes a heading. */
const ONLY_SIGNS = /^[ \t>]*(?:[-=+*_~`#|:<!\\][-=+*_~`#|: \t]*|\d{1,9}[.)]?|\[[ xX]?\]?)?[ \t]*$/;
/** The same after the sign of an item: "- [", which may become a checkbox. */
const CHECKBOX = /^[ \t>]*(?:[-+*]|\d{1,9}[.)])[ \t]+\[(?:[ xX]\]?)?[ \t]*$/;

/** The text without its last line, when that is only the beginning of something. */
export const withoutUnfinishedLine = (text: string): string => {
  const start = Math.max(text.lastIndexOf("\n"), text.lastIndexOf("\r")) + 1;
  const line = text.slice(start);
  if (!line || line.length > 200) return text;
  if (ONLY_SIGNS.test(line)) return text.slice(0, start);
  // "- [" with something above stays an item, without the bracket.
  return CHECKBOX.test(line) ? text.slice(0, start) : text;
};

/** Rows at the end of a paragraph that wait for the line below the head of their table. */
export const withoutUnfinishedTable = (paragraph: string): string => {
  const lines = paragraph.split("\n");
  // The head, and the line below it as far as it is there.
  const [last, before] = [lines[lines.length - 1], lines[lines.length - 2]];
  if (before?.startsWith("|") && /^\|?[-:| \t]*$/.test(last)) return lines.slice(0, -2).join("\n");
  return last.startsWith("|") ? lines.slice(0, -1).join("\n") : paragraph;
};

const SIGNS_AT_END = new Set("*_~`\\");
/** Without marks, half a tag, or half an entity at the end. Marks that were left out are closed anyway. */
export const withoutUnfinishedEnd = (text: string): string => {
  let end = text.length;
  while (end && SIGNS_AT_END.has(text[end - 1])) end--;
  const tail = text.slice(Math.max(0, end - 300), end);
  const half = /(?:<[a-zA-Z/!?][^<>\s]*|&[#\da-zA-Z]{0,31})$/.exec(tail);
  return text.slice(0, end - (half ? half[0].length : 0));
};
