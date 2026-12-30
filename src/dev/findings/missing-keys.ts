/**
 * Rows made in a loop without key(). As long as the list stays, that is fine. When an entry comes in front of others, every row after
 * it gets what its neighbor had: all of them run again, and what they remember stays behind at the old place.
 */
import type { Group } from "../../runtime/composer.ts";
import { isComposable, isEffect, nameOf } from "../panel/composables.ts";
import { watchRuntime } from "../runtime-watch.ts";
import { appPlaces, callsTo, type AppPlaces, type Call } from "./app-places.ts";
import type { FindingStore } from "./finding-store.ts";

/** Two rows can have changed places by accident. */
const LEAST_ROWS = 3;
/** How far away the neighbor is looked for: one or a few entries came or went. */
const REACH = 5;

/** The rows of one call before its parent ran, with what they were given. */
interface Before {
  children: readonly Group[];
  rows: Map<unknown, { groups: Group[]; at: Map<Group, number>; args: (readonly unknown[])[] }>;
}
interface Moved {
  name: string;
  calls: Call[];
  count: number;
  /** The most rows in one go. */
  rows: number;
  ms: number;
  group: WeakRef<Group>;
}

const isPlain = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && Object.getPrototypeOf(value) === Object.prototype;
/** What tells a row from the others: its objects, because a number next to them is often the place in the list. A function is another one in every run. */
const partsOf = (args: readonly unknown[]): unknown[] => {
  const parts = args.flatMap((arg) => (isPlain(arg) ? Object.values(arg) : [arg])).filter((part) => typeof part !== "function");
  const objects = parts.filter((part) => typeof part === "object" && part !== null);
  return objects.length ? objects : parts;
};
const isSame = (a: readonly unknown[], b: readonly unknown[]): boolean => {
  const [one, other] = [partsOf(a), partsOf(b)];
  return one.length > 0 && one.length === other.length && one.every((part, i) => Object.is(part, other[i]));
};

export interface MissingKeys {
  stop(): void;
  forget(): void;
}

export const watchMissingKeys = (findings: FindingStore, places: AppPlaces = appPlaces, now: () => number = () => performance.now()): MissingKeys => {
  let befores = new WeakMap<Group, Before>();
  let known = new Map<string, Moved>();
  /** Of the pass that runs now, by call. */
  const passing = new Map<string, { rows: number; ms: number; group: Group }>();
  let running: { g: Group; since: number }[] = [];

  const rowsOf = (parent: Group, key: unknown): NonNullable<ReturnType<Before["rows"]["get"]>> => {
    let before = befores.get(parent);
    // The runtime makes a new list for every run.
    if (before?.children !== parent.old) befores.set(parent, (before = { children: parent.old, rows: new Map() }));
    let rows = before.rows.get(key);
    if (!rows) {
      const groups = parent.old.filter((g) => g.key === key);
      before.rows.set(key, (rows = { groups, at: new Map(groups.map((g, i) => [g, i])), args: groups.map((g) => g.args) }));
    }
    return rows;
  };

  const tell = async (call: string): Promise<void> => {
    const moved = known.get(call);
    const from = moved && (await places.callOf(moved.calls));
    if (!moved || !from || known.get(call) !== moved) return;
    // Rows that another package makes cannot be repaired here.
    if (from.key !== moved.calls[0].key) return;
    findings.put({
      id: `waste:key:${call}`, kind: "waste", cost: moved.ms, price: `${Math.round(moved.ms)} ms so far`, place: from.place, group: moved.group,
      words: `${moved.name} is called in a loop without key(). An entry came or went, and ${moved.rows} rows after it ran again with what their neighbor had.`,
      advice: `Write key(entry.id, () => ${moved.name}(...)) in the loop. Then each row stays with its entry, along with everything it remembers.`,
    });
  };
  /** After the pass, when all rows have had their turn. */
  const settle = (): void => {
    for (const [call, { rows, ms, group }] of passing) {
      if (rows < LEAST_ROWS) continue;
      const moved = known.get(call) ?? { name: nameOf(group), calls: callsTo(group), count: 0, rows: 0, ms: 0, group: new WeakRef(group) };
      known.set(call, moved);
      moved.count++;
      moved.rows = Math.max(moved.rows, rows);
      moved.ms += ms;
      moved.group = new WeakRef(group);
      void tell(call);
    }
    passing.clear();
  };

  const stop = watchRuntime({
    started(g, _fn, args) {
      const { parent } = g;
      if (!parent || !g.composed || parent.old.length < LEAST_ROWS || !isComposable(g) || isEffect(g)) return;
      const { groups, at, args: before } = rowsOf(parent, g.key);
      const index = at.get(g);
      if (groups.length < LEAST_ROWS || index === undefined || isSame(args, before[index])) return;
      for (let by = 1; by <= REACH; by++) {
        if (![index - by, index + by].some((other) => before[other] && isSame(args, before[other]))) continue;
        if (!passing.size) queueMicrotask(settle);
        const call = String(g.key);
        const noted = passing.get(call) ?? { rows: 0, ms: 0, group: g };
        noted.rows++;
        passing.set(call, noted);
        running.push({ g, since: now() });
        return;
      }
    },
    ended(g) {
      if (running.at(-1)?.g !== g) return;
      const { since } = running.pop()!;
      const noted = passing.get(String(g.key));
      if (noted) noted.ms += now() - since;
    },
  });
  return {
    stop,
    forget() {
      befores = new WeakMap();
      known = new Map();
      running = [];
    },
  };
};
