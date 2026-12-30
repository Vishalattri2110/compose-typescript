import { CannotDraw } from "../cannot-draw.ts";
import { nameOf, type CardElement } from "../element-tree.ts";
import { BROWSER_CSS } from "./browser-css.ts";
import { readColor, type Color } from "./colors.ts";
import { numberOf, type Units } from "./numbers.ts";
import { NOTHING, PROPERTIES, WITHOUT_EFFECT } from "./properties.ts";
import { readSheet, type Declaration, type Screen, type Sheet } from "./rules.ts";
import { readSelectors, type Selector } from "./selectors.ts";
import { longhands } from "./shorthands.ts";
import { readVariables, substitute, type Variables } from "./variables.ts";

/** Everything that is known about how one element looks. */
export interface Style {
  get(property: string): string;
  /** px, or null for "auto", "none", and a percentage of something that is not known. */
  length(property: string, base?: number): number | null;
  lengthOf(value: string, base?: number): number | null;
  color(property: string): Color;
  colorOf(value: string): Color;
  fontSize: number;
  /** In px. null is "normal", which every font says for itself. */
  lineHeight: number | null;
  mode: "light" | "dark";
  current: Color;
  variables: Variables;
  values: ReadonlyMap<string, string>;
}
interface Match { declaration: Declaration; layer: number; weight: number; order: number }

const INLINE = 1e6;
const DRAWN = new Set(["fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "stroke-dasharray", "fill-rule", "fill-opacity", "stroke-opacity", "opacity"]);
const DRAWINGS = new Set(["svg", "g", "path", "circle", "ellipse", "rect", "line", "polyline", "polygon"]);
/** Attributes that are as good as CSS, only weaker than all of it. */
const hintsOf = ({ tag, attributes }: CardElement): Declaration[] => {
  const hint = (property: string, value: string) => ({ property, value, isImportant: false });
  const hints: Declaration[] = [];
  const [width, height] = [attributes.get("width"), attributes.get("height")];
  if (tag === "img" || tag === "svg") {
    if (width) hints.push(hint("width", /^[\d.]+$/.test(width) ? `${width}px` : width));
    if (height) hints.push(hint("height", /^[\d.]+$/.test(height) ? `${height}px` : height));
    if (tag === "img" && Number(width) && Number(height)) hints.push(hint("aspect-ratio", `auto ${width} / ${height}`));
  }
  if (DRAWINGS.has(tag)) for (const [name, value] of attributes) if (DRAWN.has(name)) hints.push(hint(name, value));
  return hints;
};

export class Cascade {
  readonly fonts: Sheet["fonts"];
  private readonly rules: { selector: Selector; layer: number; order: number; declarations: Declaration[] }[];

  constructor(css: string, private readonly screen: Screen) {
    const browser = readSheet(BROWSER_CSS, screen);
    const page = readSheet(css, screen);
    this.fonts = page.fonts;
    this.rules = [...browser.rules.map((rule) => ({ ...rule, layer: -1 })), ...page.rules].flatMap(({ selector, declarations, layer, order }) =>
      this.selectorsOf(selector).map((one) => ({ selector: one, layer, order, declarations })));
  }

  /** What is about parts that are never on a card, such as a scrollbar, does not have to be understood. */
  private selectorsOf(text: string): Selector[] {
    if (/^(from|to|[\d.]+%)$/.test(text)) return [];
    if (/::(?!before|after)[\w-]+/.test(text) && !text.includes(",")) return [];
    return readSelectors(text);
  }

  private matches(element: CardElement, pseudo: string | null): Match[] {
    const found: Match[] = [];
    for (const { selector, layer, order, declarations } of this.rules) {
      if (selector.pseudo !== pseudo || !selector.matches(element)) continue;
      for (const declaration of declarations) found.push({ declaration, layer, order, weight: selector.weight });
    }
    if (!pseudo) for (const declaration of hintsOf(element)) found.push({ declaration, layer: -0.5, order: 0, weight: 0 });
    if (!pseudo) for (const [property, value] of Object.entries(element.inline)) found.push({ declaration: { property, value, isImportant: false }, layer: INLINE, order: 0, weight: 0 });
    return found.sort((a, b) => Number(a.declaration.isImportant) - Number(b.declaration.isImportant) || (a.declaration.isImportant ? b.layer - a.layer : a.layer - b.layer) || a.weight - b.weight || a.order - b.order);
  }

  styleOf(element: CardElement, around: Style | null, pseudo: string | null = null): Style {
    const matches = this.matches(element, pseudo);
    const variables = readVariables(new Map(matches.filter(({ declaration }) => declaration.property.startsWith("--")).map(({ declaration }) => [declaration.property, declaration.value])), around?.variables ?? new Map());

    /** Every value that a property was given, from weak to strong, because a strong one may say "what the layer below says". */
    const given = new Map<string, { layer: number; value: string }[]>();
    const add = (property: string, value: string, layer: number) => {
      const all = given.get(property) ?? [];
      given.set(property, all);
      let own: string | undefined = value;
      if (value === "revert-layer" || value === "revert") own = all.findLast((one) => (value === "revert" ? one.layer < 0 : one.layer < layer))?.value ?? "unset";
      all.push({ layer, value: own });
    };
    for (const { declaration: { property, value }, layer } of matches) {
      if (property.startsWith("--") || WITHOUT_EFFECT.test(property)) continue;
      // One without a value for a variable counts as if nobody had said anything.
      const text = value.includes("var(") ? substitute(value, (name) => variables.get(name) ?? null)?.trim() ?? "unset" : value;
      if (!text) continue;
      try {
        for (const [name, own] of longhands(property, text)) {
          if (PROPERTIES.has(name)) add(name, own, layer);
          else if (!WITHOUT_EFFECT.test(name) && !NOTHING.test(own)) throw new CannotDraw(`${name}: ${own} cannot be drawn.`);
        }
      } catch (error) {
        throw error instanceof CannotDraw && !error.message.includes(" (on <") ? new CannotDraw(`${error.message.replace("Share image: ", "")} (on ${nameOf(element)})`) : error;
      }
    }

    const values = new Map<string, string>();
    for (const [name, { initial, isInherited }] of PROPERTIES) {
      const value = given.get(name)?.at(-1)?.value ?? "unset";
      const comesDown = value === "inherit" || (value === "unset" && isInherited);
      values.set(name, comesDown ? around?.values.get(name) ?? initial : value === "initial" || value === "unset" ? initial : value);
    }
    return this.computed(values, variables, around);
  }

  /** Only what comes down from the element around it. */
  anonymous(around: Style): Style {
    return this.computed(new Map([...PROPERTIES].map(([name, { initial, isInherited }]) => [name, isInherited ? around.values.get(name) ?? initial : name === "display" ? "block" : initial])), around.variables, around);
  }

  private computed(values: Map<string, string>, variables: Variables, around: Style | null): Style {
    const { width, height, mode: screenMode } = this.screen;
    const scheme = values.get("color-scheme")!;
    const mode = /dark/.test(scheme) && !/light/.test(scheme) ? "dark" : /light/.test(scheme) && !/dark/.test(scheme) ? "light" : scheme === "normal" ? "light" : screenMode;
    const outer = around?.fontSize ?? 16;
    const size = values.get("font-size")!;
    const NAMES: Record<string, number> = { small: 13, medium: 16, large: 18, "x-large": 24, "xx-large": 32, smaller: outer / 1.2, larger: outer * 1.2, "x-small": 10 };
    const fontSize = NAMES[size] ?? numberOf(size, { em: outer, lh: around?.lineHeight ?? outer * 1.2, width, height, base: outer }) ?? outer;
    values.set("font-size", `${fontSize}px`);

    const line = values.get("line-height")!;
    const lineUnits: Units = { em: fontSize, lh: around?.lineHeight ?? outer * 1.2, width, height, base: fontSize };
    const lineHeight = line === "normal" ? null : numberOf(line, lineUnits)! * (/^[\d.]+$|^calc\([^a-z%]*\)$/.test(line) ? fontSize : 1);
    // A plain number comes down as it is, and everything else as px.
    if (line !== "normal" && !/^[\d.]+$/.test(line)) values.set("line-height", `${lineHeight}px`);
    const units = (base?: number): Units => ({ em: fontSize, lh: lineHeight ?? fontSize * 1.2, width, height, base });
    for (const name of ["letter-spacing", "word-spacing"]) if (values.get(name) !== "normal") values.set(name, `${numberOf(values.get(name)!, units(fontSize))}px`);
    const weight = values.get("font-weight")!;
    const outerWeight = Number(around?.values.get("font-weight") ?? 400);
    values.set("font-weight", weight === "bold" ? "700" : weight === "normal" ? "400" : weight === "bolder" ? String(outerWeight < 350 ? 400 : outerWeight < 550 ? 700 : 900) : weight === "lighter" ? String(outerWeight < 550 ? 100 : 400) : weight);

    const current = readColor(values.get("color")!, { current: around?.current ?? [0, 0, 0, 1], mode });
    values.set("color", `color(srgb ${current.slice(0, 3).join(" ")} / ${current[3]})`);
    const colorOf = (value: string) => readColor(value, { current, mode });
    const lengthOf = (value: string, base?: number) => (/^(auto|none|normal|fit-content|max-content|min-content|stretch)$/.test(value) ? null : numberOf(value, units(base)));
    return {
      values, variables, fontSize, lineHeight, mode, current, colorOf, lengthOf,
      get: (property) => values.get(property)!,
      length: (property, base) => {
        const value = values.get(property)!;
        if (/-width$/.test(property) && /^(border|outline)/.test(property)) {
          if (values.get(property.replace(/width$/, "style")) === "none") return 0;
          return { thin: 1, medium: 3, thick: 5 }[value] ?? lengthOf(value) ?? 0;
        }
        return lengthOf(value, base);
      },
      color: (property) => colorOf(values.get(property)!),
    };
  }
}
