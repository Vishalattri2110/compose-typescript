// @vitest-environment node
import { describe, expect, it } from "vitest";
import { parseMarkdown } from "../src/markdown/index.ts";
import { KNOWN, OWN } from "./markdown-hostile-patterns.ts";

const SMALL = 50_000;
/** Four times the text needs about four times as long. Where time grows with the square, it is sixteen times. */
const TIMES = 4;
const MOST = 9;
const ROUNDS = 12;

/**
 * Compares two sizes of the same text, and no seconds, so a slow computer is no mistake. Something else may run at the same time and only ever
 * makes it slower: the best of several rounds counts, and it ends as soon as they fit.
 */
const growthOf = (make: (size: number) => string): number => {
  const texts = [make(SMALL), make(SMALL * TIMES)];
  const best = [Infinity, Infinity];
  let growth = Infinity;
  for (let round = 0; round < ROUNDS && growth > MOST; round++) {
    texts.forEach((text, i) => {
      const start = performance.now();
      parseMarkdown(text, { maxLength: Infinity });
      best[i] = Math.min(best[i], performance.now() - start);
    });
    // A clock is not exact below this.
    growth = best[1] / Math.max(best[0], 0.1);
  }
  return growth;
};

describe("a text that was made to keep the server busy", () => {
  it("is known in 63 kinds, and more against this parser", () => {
    expect(Object.keys(KNOWN)).toHaveLength(63);
    expect(Object.keys(OWN).length).toBeGreaterThan(80);
  });
  it.each(Object.entries({ ...KNOWN, ...OWN }))("needs no more time than its length: %s", (_name, make) => expect(growthOf(make)).toBeLessThan(MOST));

  it("would be found if the time grew with the square", () => {
    const text = "a".repeat(400_000);
    const slow = (size: number) => { for (let i = 0; i < size / 100; i++) text.slice(0, size).lastIndexOf("b"); };
    const time = (size: number) => Math.min(...[1, 2, 3].map(() => { const start = performance.now(); slow(size); return performance.now() - start; }));
    expect(time(200_000) / time(50_000)).toBeGreaterThan(MOST);
  });
});
