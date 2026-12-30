import { CannotDraw } from "../cannot-draw.ts";
import { endOf, find } from "./split.ts";

export type Variables = ReadonlyMap<string, string>;
const MOST_LENGTH = 100_000;

/** Puts values in place of var(). null when one is missing that has no value for that case. */
export const substitute = (value: string, valueOf: (name: string) => string | null): string | null => {
  let out = "";
  for (let at = 0; ;) {
    const next = value.indexOf("var(", at);
    if (next < 0) return out + value.slice(at);
    // "--my-var(" is no call.
    if (next > 0 && /[\w-]/.test(value[next - 1])) {
      out += value.slice(at, next + 4);
      at = next + 4;
      continue;
    }
    const end = endOf(value, next + 3);
    const inside = value.slice(next + 4, end - 1);
    const comma = find(inside, ",");
    const name = (comma < 0 ? inside : inside.slice(0, comma)).trim();
    const own = valueOf(name) ?? (comma < 0 ? null : substitute(inside.slice(comma + 1), valueOf));
    if (own === null) return null;
    out += value.slice(at, next) + own;
    if (out.length > MOST_LENGTH) throw new CannotDraw(`the variable ${name} becomes too long.`);
    at = end;
  }
};

/** The variables of an element: its own, worked out where they are written, and those from around it. */
export const readVariables = (own: Map<string, string>, around: Variables): Variables => {
  if (!own.size) return around;
  const all = new Map(around);
  for (const name of own.keys()) all.delete(name);
  const open = new Set<string>();
  const done = new Set<string>();
  const valueOf = (name: string): string | null => {
    if (!own.has(name) || done.has(name)) return all.get(name) ?? null;
    // One that is made from itself has no value.
    if (open.has(name)) return null;
    const text = own.get(name)!;
    open.add(name);
    const word = text.trim();
    const value = word === "initial" ? null : word === "inherit" || word === "unset" ? around.get(name) ?? null : substitute(text, valueOf);
    open.delete(name);
    done.add(name);
    if (value !== null) all.set(name, value);
    return value;
  };
  for (const name of own.keys()) valueOf(name);
  return all;
};
