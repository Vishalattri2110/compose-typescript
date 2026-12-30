// @vitest-environment node
import { describe, expect, it } from "vitest";
import { compare, randomFrom, randomText, type Difference } from "./markdown-random.ts";

/** More of them, and others: `MARKDOWN_TEXTS=500000 MARKDOWN_SEED=42 npx vitest run tests/markdown-random.test.ts` */
const TEXTS = Number(process.env.MARKDOWN_TEXTS ?? 15_000);
const SEED = Number(process.env.MARKDOWN_SEED ?? 1);

describe("random texts", () => {
  it("become the same tree as in markdown-it, or there is a reason", () => {
    const random = randomFrom(SEED);
    const sums: Partial<Record<Difference, number>> = {};
    const unexplained: unknown[] = [];
    for (let i = 0; i < TEXTS; i++) {
      const text = randomText(random);
      const { difference, ours, theirs } = compare(text);
      sums[difference] = (sums[difference] ?? 0) + 1;
      if (difference === "unexplained") unexplained.push({ text, ours, theirs });
    }
    expect(unexplained.slice(0, 3)).toEqual([]);
    // Reasons are for a few. If they were for many, they would hide something.
    expect(sums.none! / TEXTS).toBeGreaterThan(0.98);
  }, 600_000);

  /** Every reason in compare(), with a text that needs it. */
  it.each<[Difference, string]>([
    ["none", "a *b* [c](d)"], ["link in a link", "[<ab:c>](u)"], ["as CommonMark", "`a\n  b`"], ["head of a table", "- --|:-:\n|:-|\n   |:-|"],
  ])("differ for a reason: %s", (difference, text) => expect(compare(text).difference).toBe(difference));
  it("leave two kinds of tables to GitHub's rules", () => {
    expect(JSON.parse(compare("|a|\n---").ours)).toMatchObject([{ type: "heading", level: 2 }]);
    expect(JSON.parse(compare("> a | b\n|-|-|").ours)).toMatchObject([{ type: "quote" }]);
  });
});
