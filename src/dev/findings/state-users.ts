/** Who reads one state, and who writes it. Readers are known at any time. Writers only show up when they write. */
import { runningGroup, type Group } from "../../runtime/composer.ts";
import { peekState, type Observer, type Source } from "../../runtime/state.ts";
import { watchRuntime } from "../runtime-watch.ts";
import { NOBODY, type Origin, type StartedWorkWatch } from "./started-work.ts";

export interface Writer {
  stack: string;
  /** What it was part of, such as "click on “Save”" or a composable. */
  by: string | null;
  count: number;
}
export interface Reader {
  /** Null for a state that is worked out from this one, and for code outside of composables. */
  group: Group | null;
  name: string;
  /** How many rows of a list, for example, read it at the same place. */
  count: number;
  /** Who reads the derived state in turn. */
  inside: Reader[];
}

const MAX_KEPT = 100;
const MAX_DEPTH = 4;

interface Write {
  error: Error;
  by: string | null;
}
export interface StateWrites {
  start(): void;
  stop(): void;
  of(source: Source): Writer[];
}

const nameOfOrigin = ({ event, ownerName }: Origin): string | null => (event ? `${event.type}${event.target && ` on ${event.target}`}` : ownerName);

/** The last writes of every state, while the panel is open. */
export const createStateWrites = (origin: StartedWorkWatch["origin"] = () => NOBODY): StateWrites => {
  let writes = new WeakMap<Source, Write[]>();
  let stopWatching: (() => void) | null = null;
  return {
    start() {
      stopWatching ??= watchRuntime({
        changed(source) {
          let known = writes.get(source);
          if (!known) writes.set(source, (known = []));
          known.push({ error: new Error(), by: runningGroup()?.fn?.name || nameOfOrigin(origin()) });
          if (known.length > MAX_KEPT * 2) known.splice(0, MAX_KEPT);
        },
      });
    },
    stop() {
      stopWatching?.();
      stopWatching = null;
      writes = new WeakMap();
    },
    of(source) {
      const found = new Map<string, Writer>();
      for (const { error, by } of writes.get(source) ?? []) {
        const stack = error.stack ?? "";
        const id = `${by}|${stack}`;
        const writer = found.get(id);
        if (writer) writer.count++;
        else found.set(id, { stack, by, count: 1 });
      }
      return [...found.values()].sort((a, b) => b.count - a.count);
    },
  };
};

/** Those at the same place in the code are one. */
export const readersOf = (source: Source, nameOf: (g: Group) => string, depth = 0): Reader[] => {
  const found = new Map<unknown, Reader>();
  for (const observer of source["observers"] as Set<Observer>) {
    const isGroup = "restartable" in observer;
    const g = isGroup ? (observer as Group) : null;
    const isDerived = !g && peekState(observer) !== null;
    const id: unknown = g ? `${String(g.key)}:${nameOf(g)}` : observer;
    const known = found.get(id);
    if (known) known.count++;
    else found.set(id, { group: g, name: g ? nameOf(g) : isDerived ? "A derived state" : "Code outside of composables", count: 1, inside: isDerived && depth < MAX_DEPTH ? readersOf(observer as unknown as Source, nameOf, depth + 1) : [] });
  }
  return [...found.values()];
};
