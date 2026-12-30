// @vitest-environment node
import { describe, expect, it } from "vitest";
import { parseMarkdown } from "../src/markdown/index.ts";
import { KNOWN, OWN } from "./markdown-hostile-patterns.ts";

const LETTERS = 400_000;
const TEXTS = 32;
/** One long text needs as long as 32 short ones with as many letters. Where time grows with the square, it needs up to 32 times as long. */
const MOST = 4;
const ROUNDS = 12;

/**
 * Compares the same amount of work and no seconds: one long text, and short ones that are as long together. So a slow computer is no mistake, and
 * neither is the time for cleaning up the memory, which both need. What else runs at the same time only ever makes one of them slower: the best of
 * several rounds counts, and it ends as soon as they fit.
 */
const growthOf = (make: (size: number) => string, read: (text: string) => unknown = (text) => parseMarkdown(text, { maxLength: Infinity })): number => {
  const [short, long] = [make(LETTERS / TEXTS), make(LETTERS)];
  const time = (texts: string[]): number => {
    const start = performance.now();
    const kept = texts.map(read);
    return kept.length && performance.now() - start;
  };
  const several = Array.from({ length: TEXTS }, () => short);
  let [bestShort, bestLong] = [Infinity, Infinity];
  // The first time is slow, until the code is compiled. A slow short text would hide everything.
  time(several);
  for (let round = 0; round < ROUNDS; round++) {
    bestShort = Math.min(bestShort, time(several));
    bestLong = Math.min(bestLong, time([long]));
    if (bestLong / bestShort < MOST) break;
  }
  return bestLong / bestShort;
};

describe("a text that was made to keep the server busy", () => {
  it("is known in 63 kinds, and more against this parser", () => {
    expect(Object.keys(KNOWN)).toHaveLength(63);
    expect(Object.keys(OWN).length).toBeGreaterThan(80);
  });
  it.each(Object.entries({ ...KNOWN, ...OWN }))("needs no more time than its length: %s", (_name, make) => expect(growthOf(make)).toBeLessThan(MOST));

  it("would be found if the time grew with the square", () => {
    // Looking through the whole rest at every fifth letter is a mistake that this parser had once.
    const slow = (text: string) => { for (let at = 0; at < text.length; at += 5) if (text.indexOf("www.", at) >= 0) throw new Error("There is none"); };
    expect(growthOf(KNOWN["short lines"], slow)).toBeGreaterThan(MOST);
  });
});
