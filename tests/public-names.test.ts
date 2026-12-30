// @vitest-environment node
import { expect, it } from "vitest";
// @ts-expect-error plain JS module
import { missingIn, readList, readPublicNames } from "../scripts/public-names.mjs";

/** Since 1.0 a name is a promise until 2.0. What is new gets into the list, and what is gone stops here. */
it("everything that was public still is, with its options and members", async () => {
  const [list, now] = [readList(), await readPublicNames()];
  expect(list.size).toBeGreaterThan(30);
  const gone: string[] = missingIn(list, now);
  expect(gone, [
    "These names are promised until 2.0, and are gone. Bring them back, so the code of others goes on working.",
    "Parts for the framework alone begin their description with @internal. On purpose, for a new version like 2.0: node scripts/public-names.mjs --removed",
    ...gone,
  ].join("\n")).toEqual([]);
  const added: string[] = missingIn(now, list);
  expect(added, `These are public now, and with that promised. If you mean it: node scripts/public-names.mjs\n${added.join("\n")}`).toEqual([]);
}, 60_000);

it("says what is gone", () => {
  const entries = (names: [string, string[]][]) => new Map([["compose-typescript/ui", new Map(names.map(([name, parts]) => [name, new Set(parts)]))]]);
  const before = entries([["Dialog", ["label", "open"]], ["Text", []]]);
  expect(missingIn(before, entries([["Dialog", ["open", "title"]]]))).toEqual(['compose-typescript/ui: Dialog, its "label"', "compose-typescript/ui: Text"]);
  expect(missingIn(before, new Map())).toHaveLength(2);
});
