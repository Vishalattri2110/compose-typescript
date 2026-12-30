import { CannotDraw } from "../cannot-draw.ts";
import { callOf, split } from "./split.ts";

type Pairs = [property: string, value: string][];
const SIDES = ["top", "right", "bottom", "left"];
/** Written for texts from left to right, the only ones that can be drawn. */
const LOGICAL: Record<string, string[]> = { block: ["top", "bottom"], inline: ["left", "right"], "block-start": ["top"], "block-end": ["bottom"], "inline-start": ["left"], "inline-end": ["right"] };
const CORNERS = ["top-left", "top-right", "bottom-right", "bottom-left"];
const LOGICAL_CORNERS: Record<string, string> = { "start-start": "top-left", "start-end": "top-right", "end-end": "bottom-right", "end-start": "bottom-left" };
const STYLES = /^(none|hidden|solid|dashed|dotted|double|groove|ridge|inset|outset)$/;
const isLength = (word: string) => /^([+-]?[\d.]|(calc|min|max|clamp)\()/.test(word) || /^(thin|medium|thick)$/.test(word);

const four = <T>([a, b = a, c = a, d = b]: T[]): T[] => [a, b, c, d];
const WIDE = /^(inherit|initial|unset|revert|revert-layer)$/;

/** A line: how thick, what kind, and which color, in any order. */
const line = (value: string): { width: string; style: string; color: string } => {
  const found = { width: "medium", style: "none", color: "currentcolor" };
  for (const word of split(value, " ")) {
    if (STYLES.test(word)) found.style = word;
    else if (isLength(word)) found.width = word;
    else found.color = word;
  }
  return found;
};
const lineOf = (sides: string[], value: string): Pairs => {
  if (WIDE.test(value)) return sides.flatMap((side) => ["width", "style", "color"].map((part): [string, string] => [`border-${side}-${part}`, value]));
  const { width, style, color } = line(value);
  return sides.flatMap((side): Pairs => [[`border-${side}-width`, width], [`border-${side}-style`, style], [`border-${side}-color`, color]]);
};

const background = (value: string): Pairs => {
  const layers = split(value, ",");
  const all = { image: [] as string[], position: [] as string[], size: [] as string[], repeat: [] as string[], clip: [] as string[] };
  let color = "transparent";
  layers.forEach((layer, i) => {
    let [image, repeat, clip]: string[] = ["none", "repeat", "border-box"];
    const [before, after] = split(layer, "/");
    const [place, size]: [string[], string[]] = [[], []];
    const read = (words: string[], target: string[]) => {
      for (const word of words) {
        if (word === "none") continue;
        if (/^(url|[\w-]*gradient|image-set)\(/.test(word)) image = word;
        else if (/^(repeat|no-repeat|repeat-x|repeat-y|space|round)$/.test(word)) repeat = word;
        else if (/^(border|padding|content)-box$/.test(word) || word === "text") clip = word;
        else if (/^(scroll|fixed|local)$/.test(word)) continue;
        else if (isLength(word) || /^(left|right|top|bottom|center|cover|contain|auto)$/.test(word)) target.push(word);
        else if (i === layers.length - 1) color = word;
        else throw new CannotDraw(`the background ${value} is not known.`);
      }
    };
    read(split(before, " "), place);
    if (after) read(split(after, " "), size);
    all.image.push(image);
    all.position.push(place.join(" ") || "0% 0%");
    all.size.push(size.join(" ") || "auto");
    all.repeat.push(repeat);
    all.clip.push(clip);
  });
  return [["background-color", color], ...Object.entries(all).map(([part, values]): [string, string] => [`background-${part}`, values.join(",")])];
};

const flex = (value: string): Pairs => {
  if (value === "none") return [["flex-grow", "0"], ["flex-shrink", "0"], ["flex-basis", "auto"]];
  if (value === "auto") return [["flex-grow", "1"], ["flex-shrink", "1"], ["flex-basis", "auto"]];
  const words = split(value, " ");
  const numbers = words.filter((word) => /^[\d.]+$/.test(word));
  const basis = words.find((word) => !/^[\d.]+$/.test(word)) ?? (numbers.length > 2 ? numbers[2] : "0%");
  return [["flex-grow", numbers[0] ?? "1"], ["flex-shrink", numbers[1] ?? "1"], ["flex-basis", basis]];
};

const decoration = (value: string): Pairs => {
  const found = { line: [] as string[], color: "currentcolor", style: "solid", thickness: "auto" };
  for (const word of split(value, " ")) {
    if (/^(none|underline|overline|line-through|blink)$/.test(word)) found.line.push(word);
    else if (/^(solid|double|dotted|dashed|wavy)$/.test(word)) found.style = word;
    else if (isLength(word) || word === "auto" || word === "from-font") found.thickness = word;
    else found.color = word;
  }
  return [["text-decoration-line", found.line.join(" ") || "none"], ["text-decoration-color", found.color], ["text-decoration-style", found.style], ["text-decoration-thickness", found.thickness]];
};

const PAIRS: Record<string, [string, string]> = {
  gap: ["row-gap", "column-gap"], "grid-gap": ["row-gap", "column-gap"], overflow: ["overflow-x", "overflow-y"], "place-items": ["align-items", "justify-items"],
  "place-content": ["align-content", "justify-content"], "place-self": ["align-self", "justify-self"], "flex-flow": ["flex-direction", "flex-wrap"],
};
const SAME: Record<string, string> = {
  "inline-size": "width", "block-size": "height", "min-inline-size": "min-width", "max-inline-size": "max-width", "min-block-size": "min-height", "max-block-size": "max-height",
  "word-wrap": "overflow-wrap", "-webkit-line-clamp": "line-clamp", "text-wrap": "text-wrap-style", "-webkit-text-fill-color": "text-fill",
};
const FONT = ["font-family", "font-size", "font-weight", "font-style", "line-height"];

/** Takes a declaration apart until every part is about one thing. */
export const longhands = (property: string, value: string): Pairs => {
  const isWide = WIDE.test(value);
  const spread = (names: string[], values: string[] = split(value, " ")): Pairs => names.map((name, i) => [name, isWide ? value : four(values)[i]]);
  if (SAME[property]) return property === "text-wrap" && value === "nowrap" ? [["white-space", "nowrap"]] : [[SAME[property], value]];
  if (property === "flex-flow" && !isWide) return split(value, " ").map((word) => [/wrap/.test(word) ? "flex-wrap" : "flex-direction", word]);
  if (PAIRS[property]) {
    const words = split(value, " ");
    return PAIRS[property].map((name, i) => [name, words[i] ?? words[0]]);
  }
  if (property === "margin" || property === "padding") return spread(SIDES.map((side) => `${property}-${side}`));
  if (property === "inset") return spread(SIDES);
  const logical = /^(margin|padding|inset|border)-(block|inline)(-start|-end)?(?:-(width|style|color))?$/.exec(property);
  if (logical) {
    const [, kind, axis, end = "", part] = logical;
    const sides = LOGICAL[axis + end];
    if (kind === "border" && !part) return lineOf(sides, value);
    const words = split(value, " ");
    return sides.map((side, i) => [kind === "inset" ? side : `${kind}-${side}${part ? `-${part}` : ""}`, words[i] ?? words[0]]);
  }
  if (property === "border") return lineOf(SIDES, value);
  if (/^border-(top|right|bottom|left)$/.test(property)) return lineOf([property.slice(7)], value);
  const part = /^border-(width|style|color)$/.exec(property)?.[1];
  if (part) return spread(SIDES.map((side) => `border-${side}-${part}`));
  if (property === "border-radius") {
    const [across, down = across] = split(value, "/").map((side) => four(split(side, " ")));
    return CORNERS.map((corner, i) => [`border-${corner}-radius`, isWide ? value : across[i] === down[i] ? across[i] : `${across[i]} ${down[i]}`]);
  }
  const corner = /^border-(start|end)-(start|end)-radius$/.exec(property);
  if (corner) return [[`border-${LOGICAL_CORNERS[`${corner[1]}-${corner[2]}`]}-radius`, value]];
  if (property === "background" && !isWide) return background(value);
  if (property === "background") return ["color", "image", "position", "size", "repeat", "clip"].map((name) => [`background-${name}`, value]);
  if (property === "flex" && !isWide) return flex(value);
  if (property === "flex") return [["flex-grow", value], ["flex-shrink", value], ["flex-basis", value]];
  if (property === "text-decoration") return isWide ? ["line", "color", "style", "thickness"].map((name) => [`text-decoration-${name}`, value]) : decoration(value);
  if (property === "outline") {
    if (isWide) return [["outline-width", value], ["outline-style", value], ["outline-color", value]];
    const { width, style, color } = line(value);
    return [["outline-width", width], ["outline-style", style], ["outline-color", color]];
  }
  if (property === "font") {
    if (isWide) return FONT.map((name) => [name, value]);
    throw new CannotDraw(`the shorthand font: ${value} is not known. Say font-size, font-family, and the others one by one.`);
  }
  if (property === "grid-column") {
    const [start, end] = split(value, "/");
    const span = /^span\s+(\d+)$/.exec(end ?? start)?.[1];
    if (start === "1" && end === "-1") return [["grid-column-span", "all"]];
    if (span) return [["grid-column-span", span]];
    if (value === "auto" || isWide) return [["grid-column-span", "1"]];
    throw new CannotDraw(`grid-column: ${value} is not known. A span works.`);
  }
  if (property === "transition" || property === "animation" || property === "list-style") return [];
  return [[property, value]];
};

/** Whether something is an image from an address. */
export const addressOf = (value: string): string | null => {
  const call = callOf(value);
  return call?.name === "url" ? call.inside.replace(/^(["'])(.*)\1$/, "$2") : null;
};
