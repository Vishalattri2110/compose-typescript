import { CannotDraw } from "../cannot-draw.ts";
import { callOf, split } from "./split.ts";

/** What the units stand for. `base` is what 100% is, or undefined where that is not known. */
export interface Units { em: number; lh: number; width: number; height: number; base?: number; /** Names in a color made from another one, such as `l`. */ names?: Readonly<Record<string, number>> }

const unitOf = (unit: string, units: Units): number | null => {
  switch (unit) {
    case "": case "px": return 1;
    case "em": return units.em;
    case "rem": return 16;
    case "lh": return units.lh;
    case "%": return units.base === undefined ? null : units.base / 100;
    case "vw": case "svw": case "dvw": case "lvw": case "vi": case "cqw": case "cqi": return units.width / 100;
    case "vh": case "svh": case "dvh": case "lvh": case "vb": return units.height / 100;
    case "vmin": return Math.min(units.width, units.height) / 100;
    case "vmax": return Math.max(units.width, units.height) / 100;
    case "pt": return 4 / 3;
    case "cm": return 96 / 2.54;
    case "mm": return 96 / 25.4;
    case "in": return 96;
    case "deg": return 1;
    case "turn": return 360;
    case "rad": return 180 / Math.PI;
    case "grad": return 0.9;
    default: return null;
  }
};

const FUNCTIONS: Record<string, (values: number[]) => number> = {
  min: (v) => Math.min(...v), max: (v) => Math.max(...v), clamp: ([low, v, high]) => Math.max(low, Math.min(v, high)), abs: ([v]) => Math.abs(v), sign: ([v]) => Math.sign(v),
  sqrt: ([v]) => Math.sqrt(v), pow: ([v, by]) => v ** by, mod: ([v, by]) => ((v % by) + by) % by, rem: ([v, by]) => v % by, round: ([v, by = 1]) => Math.round(v / by) * by,
};

const calculate = (text: string, units: Units): number | null => {
  const terms = split(text.replace(/([*/])/g, " $1 "), " ");
  const values: number[] = [];
  let [sign, by]: [number, "*" | "/" | null] = [1, null];
  for (const term of terms) {
    if (term === "+" || term === "-") {
      sign = term === "-" ? -1 : 1;
      by = null;
      values.push(NaN);
    } else if (term === "*" || term === "/") by = term;
    else {
      const value = numberOf(term.startsWith("(") ? term.slice(1, -1) : term, units, true);
      if (value === null) return null;
      if (by) values[values.length - 1] = by === "*" ? values.at(-1)! * value : values.at(-1)! / value;
      else if (Number.isNaN(values.at(-1))) values[values.length - 1] = sign * value;
      else values.push(value);
      by = null;
    }
  }
  return values.reduce((sum, value) => sum + value, 0);
};

/** A length, a number, or an angle, as px, as it is, or in degrees. null when it has a percentage and there is nothing it could be of. */
export const numberOf = (text: string, units: Units, isInside = false): number | null => {
  const word = text.trim();
  const plain = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)([a-z%]*)$/i.exec(word);
  if (plain) {
    const by = unitOf(plain[2].toLowerCase(), units);
    if (by === null && plain[2] !== "%") throw new CannotDraw(`the unit in ${word} is not known.`);
    return by === null ? null : Number(plain[1]) * by;
  }
  const name = word.toLowerCase();
  if (units.names && Object.hasOwn(units.names, name)) return units.names[name];
  if (name === "infinity") return 1e9;
  if (name === "pi") return Math.PI;
  const call = callOf(word);
  if (call?.name === "calc") return calculate(call.inside, units);
  if (call && Object.hasOwn(FUNCTIONS, call.name)) {
    const values = split(call.inside, ",").filter((part) => !/^(nearest|up|down|to-zero)$/.test(part)).map((part) => calculate(part, units));
    return values.includes(null) ? null : FUNCTIONS[call.name](values as number[]);
  }
  if (isInside && /[\s*/+]/.test(word)) return calculate(word, units);
  throw new CannotDraw(`the value ${word} is not known.`);
};
