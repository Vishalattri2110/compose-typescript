/** Notes for a short while who writes and who reads which state, to tell why something does not come to rest. */
import { runningGroup, type Group } from "../../runtime/composer.ts";
import { hotFileOf } from "../../runtime/hot.ts";
import { peekState, type Source } from "../../runtime/state.ts";
import { definitionFile, nameOf } from "../panel/composables.ts";
import { createStateNames, type StateHome } from "../panel/state-names.ts";
import { watchRuntime } from "../runtime-watch.ts";

/** A composable as plain data, because groups that left the page must not be kept. The ones around it follow, the nearest first. */
export type Around = { name: string; file: string | null; isHot: boolean }[];
export interface LoopStep {
  /** Null when it was written later, in a timer or after a request. */
  writer: Around | null;
  /** Where the state is remembered. */
  home: StateHome | null;
  /** Stacks. They lead to the lines. */
  writtenAt: string;
  reader: Around;
  readAt: string | null;
}

interface Write {
  writer: Group | null;
  stack: string;
}
/** The last write of a state, and how many there were. */
interface Written extends Write {
  count: number;
}
export interface LoopTrace {
  start(): void;
  stop(): void;
  /** The way from what `g` reads back to who wrote it, and why that one ran. In the order in which it happens. */
  stepsTo(g: Group): LoopStep[];
}

const MAX_STEPS = 5;
const FRAMES = 60;
const stackHere = (): string => {
  const limits = Error as { stackTraceLimit?: number };
  const before = limits.stackTraceLimit;
  limits.stackTraceLimit = FRAMES;
  const { stack } = new Error();
  limits.stackTraceLimit = before;
  return stack ?? "";
};

export const aroundOf = (from: Group): Around => {
  const found: Around = [];
  for (let g: Group | null = from; g; g = g.parent) {
    if (g.restartable && g.fn && g.parent) found.push({ name: nameOf(g), file: definitionFile(g), isHot: hotFileOf(g.fn) !== undefined });
  }
  return found;
};

export const createLoopTrace = (): LoopTrace => {
  const nameState = createStateNames();
  let writes = new Map<Source, Written>();
  let reads = new WeakMap<Group, Map<Source, string>>();
  let effectOwner: Group | null = null;
  /** The change that is going on. A derived state changes because of it, on the same line. */
  let latest: Write | null = null;
  let stopWatching: (() => void) | null = null;

  /** The nearest composable, from `g` outwards, that reads something that was written. Of several states, the one that changed most. */
  const causeOf = (g: Group): { reader: Group; source: Source; readAt: string } | null => {
    for (let reader: Group | null = g; reader; reader = reader.parent) {
      let most = 0;
      let cause: { reader: Group; source: Source; readAt: string } | null = null;
      for (const [source, readAt] of reads.get(reader) ?? []) {
        const { count } = writes.get(source) ?? { count: 0 };
        if (count > most) [most, cause] = [count, { reader, source, readAt }];
      }
      if (cause) return cause;
    }
    return null;
  };

  return {
    start() {
      stopWatching ??= watchRuntime({
        effect(owner) { effectOwner = owner; },
        changed(source) {
          if (!peekState(source)?.isDerived || !latest) latest = { writer: effectOwner ?? runningGroup(), stack: stackHere() };
          writes.set(source, { ...latest, count: (writes.get(source)?.count ?? 0) + 1 });
        },
        read(source, reader) {
          if (!("restartable" in reader)) return;
          const g = reader as Group;
          let known = reads.get(g);
          if (!known) reads.set(g, (known = new Map()));
          // The first line is enough, and a list can be read a thousand times.
          if (!known.has(source)) known.set(source, stackHere());
        },
      });
    },
    stop() {
      stopWatching?.();
      stopWatching = effectOwner = latest = null;
      writes = new Map();
      reads = new WeakMap();
    },
    stepsTo(g) {
      const steps: LoopStep[] = [];
      const readers: Group[] = [];
      for (let from: Group | null = g; from && steps.length < MAX_STEPS; ) {
        const cause = causeOf(from);
        if (!cause) break;
        // Back at one that was there before: what came earlier in this list only leads into the circle.
        const seen = readers.indexOf(cause.reader);
        if (seen >= 0) {
          steps.splice(0, seen);
          break;
        }
        const { writer, stack } = writes.get(cause.source)!;
        readers.push(cause.reader);
        steps.push({ writer: writer && aroundOf(writer), home: nameState(cause.source, cause.reader), writtenAt: stack, reader: aroundOf(cause.reader), readAt: cause.readAt });
        from = writer;
      }
      return steps.reverse();
    },
  };
};
