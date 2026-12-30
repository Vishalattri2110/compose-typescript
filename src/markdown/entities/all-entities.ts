import type { EntityLookup } from "../nodes.ts";
import { ALL_NAMES } from "./all-names.ts";

let names: Map<string, string> | undefined;
const unpack = (): Map<string, string> => {
  const found = new Map<string, string>();
  let last = "";
  for (const [, same, rest, characters] of ALL_NAMES.matchAll(/(\d)(\w+) ([^]+?);(?=\d|$)/g)) {
    last = last.slice(0, Number(same)) + rest;
    found.set(last, characters);
  }
  return found;
};

/**
 * All 2,125 names of the HTML standard, about 10 kB more to download: `parseMarkdown(text, { entities: allEntities })`. In load() and
 * while building that costs nobody anything.
 */
export const allEntities: EntityLookup = (name) => (names ??= unpack()).get(name);
