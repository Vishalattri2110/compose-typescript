import { PAGE } from "../host/root-of.ts";
import { currentRegistry, hasOwnPage, LAYER_ORDER, setRegistry, StyleRegistry } from "../style/css-registry.ts";
import { buildPageCss, prepareRegistry, type PageStyle } from "../style/page-css.ts";

/** What scrolls behind a dialog is the page of somebody else. See lockForeignPage(). */
const PAGE_LOCK = "html:has(dialog[open]){overflow:hidden}";
const FONT = /@font-face\{[^}]*\}/g;
/** Where a selector for the whole page begins. */
const WHOLE_PAGE = /(^|[{},;])(:root|html|body)(?=[\s{,:.[>+~])/g;
/** Not in media queries, which count from the text size of the browser anyway. */
const REM = /(@(?:media|container)[^{]*)|(?<![\w.-])(-?\d*\.?\d+)rem\b/g;

/**
 * Outside of everything that the framework styles. Nothing is inherited from the page, and `--k-rem` is the text size that people chose in
 * their browser, whatever the page has made of it.
 */
export const FRAME = "data-k-frame";
const frameCss = (rem: string): string =>
  `:host{display:block}:host([hidden]){display:none}` +
  `[${FRAME}]{all:initial;display:block;height:100%;font-size:medium;--k-rem:${rem};--k-ring:initial;--k-placeholder:initial;--k-link:initial}`;

/** Lets `--k-rem` keep its length in px where the text is larger. Browsers that cannot do that take the text size of the page. */
const registerRem = (): string => {
  if (!globalThis.CSS?.registerProperty) return "1rem";
  try {
    CSS.registerProperty({ name: "--k-rem", syntax: "<length>", inherits: true, initialValue: "16px" });
  } catch {
    // Another build was here first, and it means the same everywhere.
  }
  return "1em";
};

const knownFonts = new Set<string>();
let fonts: CSSStyleSheet | undefined;
/** Browsers ignore the fonts of a shadow root, so these go to the page. They only give a name to a file. */
const addFont = (face: string): void => {
  if (knownFonts.has(face)) return;
  knownFonts.add(face);
  if (!fonts) document.adoptedStyleSheets = [...document.adoptedStyleSheets, (fonts = new CSSStyleSheet())];
  fonts.insertRule(face);
};

/** The styles of a whole page as those of one element in it. */
export const isolated = (css: string): string =>
  css.replace(FONT, (face) => (addFont(face), "")).replace(PAGE_LOCK, "")
    .replace(WHOLE_PAGE, (_, before: string, what: string) => `${before}${what === ":root" ? `[${PAGE}]` : `:where([${PAGE}])`}`)
    .replace(REM, (whole, query: string | undefined, count: string) => (query ? whole : `calc(${count} * var(--k-rem))`));

export interface IsolatedStyles {
  registry: StyleRegistry;
  sheet: CSSStyleSheet;
}
const made: { from: unknown[]; styles: IsolatedStyles }[] = [];

/** One style sheet for all elements with the same themes. */
export const isolatedStylesFor = (style: PageStyle): IsolatedStyles => {
  const from = [style.globalStyles, style.theme, ...(style.themes ?? [])];
  const known = made.find((x) => x.from.length === from.length && x.from.every((part, i) => part === from[i]));
  if (known) return known.styles;
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(frameCss(registerRem()) + isolated(LAYER_ORDER + buildPageCss(style)));
  const rules = { cssRules: sheet.cssRules, insertRule: (rule: string, at: number) => sheet.insertRule(isolated(rule), at) };
  const styles = { sheet, registry: prepareRegistry(new StyleRegistry(rules as unknown as CSSStyleSheet), style) };
  made.push({ from, styles });
  // What is made outside of a composition, such as the picture of something that is dragged, has its styles here.
  if (made.length === 1 && !hasOwnPage()) setRegistry(styles.registry);
  return styles;
};

/** Runs something that adds styles, and puts back what others use. */
export const withRegistry = (registry: StyleRegistry, work: () => void): void => {
  const before = currentRegistry();
  setRegistry(registry);
  try {
    work();
  } finally {
    setRegistry(before);
  }
};

/**
 * Keeps the page in place behind a dialog. A style sheet and not `style` of <html>: when two builds have a dialog open, each of them would
 * put back what it found there, and the page could stay locked.
 */
export const lockForeignPage = (): (() => void) => {
  const sheet = new CSSStyleSheet();
  const hasScrollbar = innerWidth > document.documentElement.clientWidth;
  sheet.replaceSync(`html{overflow:hidden!important${hasScrollbar ? ";scrollbar-gutter:stable!important" : ""}}`);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  return () => { document.adoptedStyleSheets = document.adoptedStyleSheets.filter((x) => x !== sheet); };
};
