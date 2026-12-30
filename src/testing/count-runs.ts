import { flushSync, observeRuns } from "../runtime/composer.ts";

export interface RunCount {
  total: number;
  /** Runs per composable name, most first. */
  byName: [name: string, runs: number][];
}
/** Counts which composables run because of `action`, to check that a small change stays small. */
export const countRuns = async (action: () => unknown): Promise<RunCount> => {
  const runs = new Map<string, number>();
  observeRuns((fn) => runs.set(fn.name || "(content)", (runs.get(fn.name || "(content)") ?? 0) + 1));
  try {
    await action();
    flushSync();
  } finally {
    observeRuns(null);
  }
  return { total: [...runs.values()].reduce((a, b) => a + b, 0), byName: [...runs].sort((a, b) => b[1] - a[1]) };
};

/** Exactly this often, or up to a number that is still fine. */
export type ExpectedRuns = number | { atMost: number };

const times = (count: number): string => (count === 1 ? "once" : count === 0 ? "not at all" : `${count} times`);

/**
 * Fails when `action` makes composables run more or less often than it should, so that a repair stays repaired. Only the names that are
 * given are looked at. `total` is all of them together:
 *
 *   await expectRuns(() => button.click(), { Likes: 1, Card: 0, total: { atMost: 3 } });
 */
export const expectRuns = async (action: () => unknown, expected: Record<string, ExpectedRuns>): Promise<void> => {
  if (!import.meta.env.DEV) throw new Error("expectRuns() counts nothing in a production build. Run the tests in the mode that Vitest has by default.");
  const { total, byName } = await countRuns(action);
  const runs = new Map(byName);
  const wrong = Object.entries(expected).flatMap(([name, wanted]) => {
    const count = name === "total" ? total : (runs.get(name) ?? 0);
    if (typeof wanted === "number" ? count === wanted : count <= wanted.atMost) return [];
    return [`${name === "total" ? "All together" : name} ran ${times(count)}, expected ${typeof wanted === "number" ? times(wanted) : `at most ${times(wanted.atMost)}`}.`];
  });
  if (!wrong.length) return;
  throw new Error(`${wrong.join("\n")}\nWhat ran: ${byName.length ? byName.map(([name, count]) => `${name} ${count}`).join(", ") : "nothing"}.`);
};
