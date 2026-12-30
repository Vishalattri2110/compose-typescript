import { endOf, find, split } from "./split.ts";

export interface Declaration { property: string; value: string; isImportant: boolean }
export interface Rule { layer: number; selector: string; declarations: Declaration[]; order: number }
export interface FontFaceRule { family: string; sources: string[]; weight: string; style: string; ranges: string }
export interface Sheet { rules: Rule[]; fonts: FontFaceRule[] }

export interface Screen { width: number; height: number; mode: "light" | "dark" }

export const declarationsOf = (css: string): Declaration[] =>
  split(css, ";").flatMap((text) => {
    const colon = text.indexOf(":");
    if (colon < 1) return [];
    const property = text.slice(0, colon).trim();
    const raw = text.slice(colon + 1);
    const isImportant = /!\s*important\s*$/i.test(raw);
    const value = isImportant ? raw.replace(/!\s*important\s*$/i, "") : raw;
    // A variable may hold nothing but a space, which is something else than not to be there.
    return [{ property: property.startsWith("--") ? property : property.toLowerCase(), value: property.startsWith("--") ? value : value.trim(), isImportant }];
  });

/** A picture is a screen without a pointer, on which nothing moves. */
const FACTS: Record<string, string> = {
  "prefers-reduced-motion": "reduce", "prefers-contrast": "no-preference", "forced-colors": "none", hover: "none", "any-hover": "none", pointer: "none", "any-pointer": "none",
  "prefers-reduced-transparency": "no-preference", "display-mode": "browser", scripting: "enabled", "inverted-colors": "none", update: "none",
};
const sizeOf = (text: string): number => parseFloat(text) * (/r?em$/.test(text) ? 16 : 1);

export const matchesMedia = (query: string, screen: Screen): boolean =>
  split(query.toLowerCase(), ",").some((one) => {
    const isNot = /^not\s/.test(one);
    const met = split(one.replace(/^(not|only)\s+/, ""), " ").filter((word) => word !== "and").every((word) => {
      if (word === "all" || word === "screen") return true;
      if (word === "print" || word === "speech") return false;
      const inside = word.replace(/^\(|\)$/g, "").trim();
      const [name, value] = split(inside, ":");
      const range = /^(width|height)\s*(>=|<=|>|<)\s*(\S+)$/.exec(inside);
      if (range) {
        const [side, limit] = [screen[range[1] as "width" | "height"], sizeOf(range[3])];
        return range[2] === ">=" ? side >= limit : range[2] === "<=" ? side <= limit : range[2] === ">" ? side > limit : side < limit;
      }
      const limit = /^(min|max)-(width|height)$/.exec(name);
      if (limit && value) return limit[1] === "min" ? screen[limit[2] as "width" | "height"] >= sizeOf(value) : screen[limit[2] as "width" | "height"] <= sizeOf(value);
      if (name === "prefers-color-scheme") return value === screen.mode;
      if (name === "orientation") return value === (screen.width >= screen.height ? "landscape" : "portrait");
      if (name in FACTS) return value === undefined ? FACTS[name] !== "none" && FACTS[name] !== "no-preference" : FACTS[name] === value;
      return false;
    });
    return met !== isNot;
  });

/** What is asked with "not" are ways out for older browsers. Animations by scrolling are not of use here either. */
const supports = (condition: string): boolean => !/^\s*not\b/.test(condition) && !/animation-timeline|anchor-name|position-area/.test(condition);

/**
 * The rules of a page that count for this screen. It knows as much of CSS as the framework writes: layers, media queries, and plain rules.
 * Layers are numbered by their priority. What is in none is stronger than all of them.
 */
export const readSheet = (css: string, screen: Screen): Sheet => {
  const layers: string[] = [];
  const found: { layer: string | null; selector: string; declarations: Declaration[] }[] = [];
  const fonts: FontFaceRule[] = [];
  const addLayer = (name: string) => {
    if (layers.includes(name)) return;
    // Whatever is in a layer inside of another one is weaker than what the outer one says itself.
    const around = layers.findIndex((other) => name.startsWith(`${other}.`));
    if (around < 0) layers.push(name);
    else layers.splice(around, 0, name);
  };

  const read = (text: string, layer: string | null): void => {
    for (let at = 0; at < text.length;) {
      const next = find(text, "{;", at);
      if (next < 0) return;
      const head = text.slice(at, next).trim();
      if (text[next] === ";") {
        if (/^@layer\b/.test(head)) for (const name of split(head.slice(6), ",")) addLayer(name);
        at = next + 1;
        continue;
      }
      const end = endOf(text, next);
      const body = text.slice(next + 1, end - 1);
      at = end;
      const [, rule, what] = /^@([\w-]+)\s*(.*)$/s.exec(head) ?? [];
      if (!rule) {
        // "&" and rules inside of rules are not written by the framework.
        found.push({ layer, selector: head, declarations: declarationsOf(body) });
      } else if (rule === "layer") {
        const name = layer ? `${layer}.${what.trim()}` : what.trim();
        addLayer(name);
        read(body, name);
      } else if (rule === "media") {
        if (matchesMedia(what, screen)) read(body, layer);
      } else if (rule === "supports") {
        if (supports(what)) read(body, layer);
      } else if (rule === "font-face") {
        const of = Object.fromEntries(declarationsOf(body).map(({ property, value }) => [property, value]));
        const sources = split(of.src ?? "", ",").flatMap((source) => /^url\(\s*(["']?)(.*?)\1\s*\)/.exec(source)?.[2] ?? []);
        if (sources.length) fonts.push({ family: unquoted(of["font-family"] ?? ""), sources, weight: of["font-weight"] ?? "400", style: of["font-style"] ?? "normal", ranges: of["unicode-range"] ?? "" });
      }
    }
  };
  read(css.replace(/\/\*.*?\*\//gs, ""), null);
  return { fonts, rules: found.map(({ layer, ...rule }, order) => ({ ...rule, order, layer: layer === null ? layers.length : layers.indexOf(layer) })) };
};

export const unquoted = (text: string): string => text.trim().replace(/^(["'])(.*)\1$/s, "$2").replace(/\\(.)/g, "$1");
