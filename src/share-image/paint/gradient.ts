import { CannotDraw } from "../cannot-draw.ts";
import type { Style } from "../style/cascade.ts";
import { throughSpace, type Color } from "../style/colors.ts";
import { callOf, split } from "../style/split.ts";
import type { Paint } from "./canvas.ts";
import type { Rect } from "./path.ts";

interface Stop { at: number | null; color: Color }
const DIRECTIONS: Record<string, [number, number]> = { left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] };

const readStops = (parts: string[], length: number, style: Style): { at: number; color: Color }[] => {
  const stops = parts.flatMap((part): Stop[] => {
    const words = split(part, " ");
    const places = words.filter((word) => /^([+-]?[\d.]+(%|px|r?em)?|(calc|min|max|clamp)\(.*)$/.test(word));
    const color = words.filter((word) => !places.includes(word)).join(" ");
    if (!color) throw new CannotDraw("a gradient with a hint between two colors cannot be drawn.");
    const own = style.colorOf(color);
    return places.length ? places.map((place) => ({ at: (style.lengthOf(place, length) ?? 0) / (length || 1), color: own })) : [{ at: null, color: own }];
  });
  if (stops.length < 2) throw new CannotDraw("a gradient needs two colors.");
  stops[0].at ??= 0;
  stops[stops.length - 1].at ??= 1;
  let most = -Infinity;
  for (const stop of stops) if (stop.at !== null) most = stop.at = Math.max(most, stop.at);
  for (let i = 0; i < stops.length; i++) {
    if (stops[i].at !== null) continue;
    const next = stops.findIndex((stop, k) => k > i && stop.at !== null);
    const [from, to] = [stops[i - 1].at!, stops[next].at!];
    for (let k = i; k < next; k++) stops[k].at = from + ((to - from) * (k - i + 1)) / (next - i + 1);
  }
  return stops as { at: number; color: Color }[];
};

/** Between two colors, each counts as much as it can be seen. */
const between = (stops: { at: number; color: Color }[], space: ReturnType<typeof throughSpace>, repeats: boolean): ((t: number) => Color) => {
  const own = stops.map(({ at, color }) => {
    const [a, b, c] = space ? space.from([color[0], color[1], color[2]]) : color;
    return { at, values: [a * color[3], b * color[3], c * color[3], color[3]] };
  });
  const [first, last] = [own[0], own[own.length - 1]];
  const finish = ([a, b, c, alpha]: number[]): Color => {
    if (!alpha) return [0, 0, 0, 0];
    const plain: [number, number, number] = [a / alpha, b / alpha, c / alpha];
    return [...(space ? space.to(plain) : plain), alpha];
  };
  return (given) => {
    let t = given;
    if (repeats && last.at > first.at) t = first.at + ((((given - first.at) % (last.at - first.at)) + (last.at - first.at)) % (last.at - first.at));
    if (t <= first.at) return finish(first.values);
    if (t >= last.at) return finish(last.values);
    let i = 1;
    while (own[i].at < t) i++;
    const [from, to] = [own[i - 1], own[i]];
    const part = to.at === from.at ? 1 : (t - from.at) / (to.at - from.at);
    return finish(from.values.map((v, k) => v + (to.values[k] - v) * part));
  };
};

const place = (words: string[], { width, height }: Rect, style: Style): [number, number] => {
  const [x = "50%", y = words.length ? "50%" : "50%"] = words.length === 1 && /^(top|bottom)$/.test(words[0]) ? ["50%", words[0]] : words.length === 2 && /^(top|bottom)$/.test(words[0]) ? [words[1], words[0]] : words;
  const one = (word: string, room: number) => (/^(left|top)$/.test(word) ? 0 : /^(right|bottom)$/.test(word) ? room : word === "center" ? room / 2 : style.lengthOf(word, room) ?? 0);
  return [one(x, width), one(y, height)];
};

/** linear-gradient() and radial-gradient() over a rectangle, also the repeating ones. */
export const readGradient = (value: string, rect: Rect, style: Style): Paint => {
  const call = callOf(value);
  const [, repeating, kind] = /^(repeating-)?(linear|radial)-gradient$/.exec(call?.name ?? "") ?? [];
  if (!call || !kind) throw new CannotDraw(`${value.length > 60 ? `${value.slice(0, 60)}…` : value} cannot be drawn as a background. linear-gradient and radial-gradient work.`);
  const parts = split(call.inside, ",");
  const isSetup = /^(to |in |from |at |circle|ellipse|closest|farthest|[+-]?[\d.]+(deg|turn|rad|grad)\b)/.test(parts[0]) || (kind === "radial" && /^[\d.]+(px|%|r?em)?(\s|$)/.test(parts[0]));
  let setup = isSetup ? parts.shift()! : "";
  const [, spaceName] = /\bin ([\w-]+)/.exec(setup) ?? [];
  const space = spaceName ? throughSpace(spaceName) : null;
  setup = setup.replace(/\s*\bin [\w-]+/, "").trim();
  const { x, y, width, height } = rect;

  if (kind === "linear") {
    let [dx, dy] = [0, 1];
    if (setup.startsWith("to ")) {
      const sides = split(setup.slice(3), " ").map((side) => DIRECTIONS[side]);
      if (sides.some((side) => !side)) throw new CannotDraw(`the direction "${setup}" is not known.`);
      const [sx, sy] = sides.reduce(([a, b], [c, d]) => [a + c, b + d], [0, 0]);
      // Into a corner, the middle color runs through the two others.
      [dx, dy] = sx && sy ? [sx * height, sy * width] : [sx, sy];
    } else if (setup) {
      const angle = ((style.lengthOf(setup) ?? 0) * Math.PI) / 180;
      [dx, dy] = [Math.sin(angle), -Math.cos(angle)];
    }
    const size = Math.hypot(dx, dy) || 1;
    [dx, dy] = [dx / size, dy / size];
    const length = Math.abs(width * dx) + Math.abs(height * dy);
    const colorAt = between(readStops(parts, length, style), space, Boolean(repeating));
    const [cx, cy] = [x + width / 2, y + height / 2];
    return (px, py) => colorAt(((px + 0.5 - cx) * dx + (py + 0.5 - cy) * dy) / (length || 1) + 0.5);
  }

  const [shape, position = ""] = setup.includes("at ") ? [setup.slice(0, setup.indexOf("at ")).trim(), setup.slice(setup.indexOf("at ") + 3)] : [setup];
  const [cx, cy] = place(split(position, " "), rect, style);
  const words = split(shape, " ");
  const sizes = words.filter((word) => /^[\d.]|^calc/.test(word)).map((word, i) => style.lengthOf(word, i ? height : width) ?? 0);
  const isCircle = words.includes("circle") || (sizes.length === 1 && !words.includes("ellipse"));
  const how = words.find((word) => /^(closest|farthest)-(side|corner)$/.test(word)) ?? "farthest-corner";
  const pick = how.startsWith("closest") ? Math.min : Math.max;
  const [sideX, sideY] = [pick(Math.abs(cx), Math.abs(width - cx)), pick(Math.abs(cy), Math.abs(height - cy))];
  let [rx, ry] = sizes.length ? [sizes[0], sizes[1] ?? sizes[0]] : how.endsWith("side") ? (isCircle ? [pick(sideX, sideY), pick(sideX, sideY)] : [sideX, sideY])
    : isCircle ? [Math.hypot(sideX, sideY), Math.hypot(sideX, sideY)] : [sideX * Math.SQRT2, sideY * Math.SQRT2];
  [rx, ry] = [Math.max(rx, 1e-6), Math.max(ry, 1e-6)];
  const colorAt = between(readStops(parts, rx, style), space, Boolean(repeating));
  return (px, py) => colorAt(Math.hypot((px + 0.5 - x - cx) / rx, (py + 0.5 - y - cy) / ry));
};
