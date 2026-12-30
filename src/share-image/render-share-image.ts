import { ServerHost, ServerNode } from "../host/server.ts";
import { Composition, type Content } from "../runtime/composer.ts";
import { LAYER_ORDER, setRegistry } from "../style/css-registry.ts";
import { buildPageCss, createRegistry, pageStyleOf, type ThemeOrStyle } from "../style/page-css.ts";
import { CannotDraw } from "./cannot-draw.ts";
import { pageOf, type CardElement } from "./element-tree.ts";
import { Layout } from "./layout/layout.ts";
import { BoxMaker } from "./layout/make-boxes.ts";
import { Canvas } from "./paint/canvas.ts";
import { Painter } from "./paint/painter.ts";
import type { Pixels } from "./picture/pixels.ts";
import { writePng } from "./picture/packed-png.ts";
import { readPicture } from "./picture/read-picture.ts";
import { Cascade } from "./style/cascade.ts";
import type { Screen } from "./style/rules.ts";
import { Fonts, type ShareFont } from "./text/fonts.ts";

export interface ShareImageOptions {
  /** The theme of the card, or all of `{ theme, themes, globalStyles }`, as for createApp(). */
  style?: ThemeOrStyle;
  /** Default: 1200 × 630, which every network shows */
  width?: number;
  height?: number;
  /** Default: "light" */
  mode?: "light" | "dark";
  /** For letters in upper case. Default: "en" */
  locale?: string;
  /**
   * Font files besides those of the theme. A name such as "sans-serif" stands for what a device would have. The first is for text that names none.
   * Without one, "system-ui" and "sans-serif" are drawn with Roboto, for Latin letters.
   */
  fonts?: readonly ShareFont[];
  /** Gives the bytes for the address of a picture or of a font file, such as "/assets/hills.jpg". */
  readFile?: (address: string) => Uint8Array | Promise<Uint8Array>;
}

const LARGEST = 4096;

export const checkedSize = ({ width = 1200, height = 630 }: ShareImageOptions): { width: number; height: number } => {
  for (const size of [width, height]) if (!Number.isInteger(size) || size < 1 || size > LARGEST) throw new CannotDraw(`the size ${width} × ${height} is not possible. Both have to be whole numbers up to ${LARGEST}.`);
  return { width, height };
};

const compose = (content: Content, style: ThemeOrStyle | undefined): { root: ServerNode; css: string } => {
  const own = pageStyleOf(style);
  const registry = createRegistry(own);
  const before = setRegistry(registry);
  try {
    const root = new ServerNode("root");
    new Composition(new ServerHost(), root).renderOnce(content);
    return { root, css: LAYER_ORDER + buildPageCss(own) + registry.toCss() };
  } finally {
    setRegistry(before);
  }
};

const addressesIn = (element: CardElement): string[] => [
  ...(element.tag === "img" && element.attributes.get("src") ? [element.attributes.get("src")!] : []), ...element.children.flatMap(addressesIn),
];
/** Also those in the CSS, whether they are needed or not is only known later. */
const inBackgrounds = (css: string): string[] => [...css.matchAll(/background[\w-]*:[^;{}]*?url\(\s*(["']?)([^"')]+)\1\s*\)/g)].map(([, , address]) => address);

/**
 * Draws a composable as a PNG, for the preview of a shared link:
 *
 *   const png = await renderShareImage(() => ArticleCard(article), { style: theme, fonts, readFile });
 *
 * It needs no browser. What it cannot draw is an error that names it, and never a picture that is wrong.
 */
export const renderShareImage = async (content: Content, options: ShareImageOptions = {}): Promise<Uint8Array> => {
  const { mode = "light", locale = "en", readFile } = options;
  const { width, height } = checkedSize(options);
  const { root, css } = compose(content, options.style);
  const page = pageOf(root, { mode, language: locale });
  const screen: Screen = { width, height, mode };
  const cascade = new Cascade(css, screen);

  const load = async (address: string, what: string): Promise<Uint8Array> => {
    if (/^data:/.test(address)) return new Uint8Array(Buffer.from(address.slice(address.indexOf(",") + 1), /;base64,/.test(address.slice(0, 100)) ? "base64" : "utf8"));
    if (!readFile) throw new CannotDraw(`${what} ${address} cannot be read. Pass readFile, which gives the bytes for an address.`);
    try {
      return await readFile(address);
    } catch (cause) {
      throw new CannotDraw(`${what} ${address} cannot be read: ${(cause as Error)?.message ?? cause}`);
    }
  };
  const fonts = new Fonts();
  for (const font of options.fonts ?? []) fonts.add({ ...font, data: typeof font.data === "string" ? await load(font.data, "the font") : font.data });
  await Promise.all(cascade.fonts.map(async (rule) => fonts.addRule(rule, await load(rule.sources[0], "the font"))));
  const pictures = new Map<string, Pixels>();
  await Promise.all([...new Set([...addressesIn(page), ...inBackgrounds(css)])].map(async (address) => {
    const file = await load(address, "the picture");
    try {
      pictures.set(address, readPicture(file));
    } catch (cause) {
      throw new CannotDraw(`the picture ${address} cannot be shown, because ${cause instanceof RangeError ? "it is broken" : (cause as Error).message}.`);
    }
  }));
  const pictureOf = (address: string): Pixels => {
    const found = pictures.get(address);
    if (!found) throw new CannotDraw(`the picture ${address} is not there.`);
    return found;
  };

  const box = new BoxMaker(cascade, pictureOf).rootBox(page);
  new Layout(fonts, screen).run(box);
  const canvas = new Canvas(width, height);
  new Painter({ canvas, cascade, pictureOf }).paint(box);
  return writePng({ data: canvas.bytes(), width, height });
};
