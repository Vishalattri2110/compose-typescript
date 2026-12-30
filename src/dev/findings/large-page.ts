/** More on the page than anybody can see at once. */
import type { Rule, Spotted } from "./page-audit.ts";

const MANY_ROWS = 300;
/** Heights of the window. A long text or a table of colors is not a list that somebody scrolls through. */
const TALL = 5;
const MANY_ELEMENTS = 5000;
/** What making, styling, and measuring one element takes, roughly. */
const MS_PER_ELEMENT = 0.02;
/** A part that has this much of the page is worth naming. */
const MOST = 0.6;

const number = new Intl.NumberFormat("en");
const isDrawing = (element: Element): boolean => element.namespaceURI !== "http://www.w3.org/1999/xhtml" || /^(select|datalist|optgroup|p|pre|code)$/.test(element.localName);

export const findLargeParts: Rule = ({ elements }) => {
  const found: Spotted[] = [];
  const lists = elements.filter((element) => element.childElementCount >= MANY_ROWS && !isDrawing(element));
  for (const list of lists) {
    const rows = list.childElementCount;
    if (list.getBoundingClientRect().height < TALL * innerHeight) continue;
    const isTable = /^(table|tbody)$/.test(list.localName);
    const size = list.getElementsByTagName("*").length;
    found.push({
      rule: "rows", kind: "waste", element: list, cost: size * MS_PER_ELEMENT, price: () => `${number.format(size)} elements`,
      words: ({ name, inside }) => `${name}${inside ? ` in ${inside}` : ""} has ${number.format(rows)} rows, and nearly all of them are out of view.`,
      advice: isTable ? "Show the table in pages, or only the rows that somebody looked for." : "Use LazyColumn. It keeps only the rows on the page that are near the window.",
    });
  }
  if (elements.length <= MANY_ELEMENTS || found.length) return found;
  let largest: Element = document.body;
  for (let next: Element | undefined = largest; next; ) {
    largest = next;
    next = [...largest.children].find((child) => child.getElementsByTagName("*").length > elements.length * MOST);
  }
  found.push({
    rule: "elements", kind: "waste", element: largest, cost: elements.length * MS_PER_ELEMENT, price: () => `${number.format(elements.length)} elements`,
    words: ({ name, inside }) => `There are ${number.format(elements.length)} elements on the page, most of them in ${name}${inside ? ` in ${inside}` : ""}.`,
    advice: "Every change of the layout takes longer with each of them. Show less at once: LazyColumn for lists, tabs or pages for the rest.",
  });
  return found;
};
