/** Notes everything that runs between start and stop: what ran inside of what, how long it took, and what started it. */
import type { Group } from "../../runtime/composer.ts";
import type { Observer } from "../../runtime/state.ts";
import type { Origin, UserEvent } from "../findings/started-work.ts";
import { nameOf } from "../panel/composables.ts";
import { reasonsOf, type Reason, type StateChange } from "../panel/run-reasons.ts";
import { askServer } from "../panel/source-places.ts";
import { createStateNames, type StateHome } from "../panel/state-names.ts";
import { watchRuntime } from "../runtime-watch.ts";
import { FORMAT, MAX_BARS, type Bar, type Recording, type Update } from "./recording.ts";

export interface Recorder {
  readonly isRunning: boolean;
  start(): void;
  /** Asks the dev server for names and lines, and gives back what was recorded. */
  stop(): Promise<Recording>;
}
interface OpenBar {
  g: Group;
  bar: Bar;
  reasons: Reason[];
  since: number;
  /** What the recorder itself had taken by then. */
  spent: number;
}
interface RawChange {
  home: StateHome | null;
  error: Error;
}
type RawUpdate = Omit<Update, "changes" | "event"> & { changes: RawChange[]; cause: UserEvent | null };

const nameOfEvent = ({ type, target }: UserEvent): string => `${type}${target && ` on ${target}`}`;
const round = (ms: number): number => Math.round(ms * 1000) / 1000;

export interface RecorderOptions {
  /** Who is at work, to tell which click led to a change. */
  origin(): Pick<Origin, "event">;
  /** There is more than fits, so it has stopped by itself. */
  onFull(): void;
  now?: () => number;
}

export const createRecorder = ({ origin, onFull, now = () => performance.now() }: RecorderOptions): Recorder => {
  const nameState = createStateNames();
  let stopWatching: (() => void) | null = null;
  let startedAt = 0;
  let spent = 0;
  let count = 0;
  let isCut = false;
  let updates: RawUpdate[] = [];
  let open: OpenBar[] = [];
  let reasons = new Map<Bar, Reason[]>();
  let current: RawUpdate | null = null;
  /** Changes since the last update. The next one runs because of them. */
  let waiting: { cause: UserEvent | null; changes: RawChange[] } = { cause: null, changes: [] };
  let changesOf = new WeakMap<Observer, StateChange[]>();

  const begin = (): RawUpdate => {
    const at = now() - startedAt;
    updates.push((current = { at, ms: 0, bars: [], ...waiting }));
    waiting = { cause: null, changes: [] };
    return current;
  };
  const halt = (): void => {
    stopWatching?.();
    stopWatching = null;
    current = null;
  };

  const watcher = {
    isAlone: true,
    pass(_batch: readonly Group[], left: number) {
      // The first pass of an update has the most left. Later ones only finish it.
      if (left >= 99 || !current) begin();
    },
    changed(source: StateChange["source"], readers: ReadonlySet<Observer>) {
      const from = now();
      const change: StateChange = { source, error: new Error() };
      let first: Group | null = null;
      for (const reader of readers) {
        if (!("restartable" in reader)) continue;
        first ??= reader as Group;
        const known = changesOf.get(reader);
        if (known) known.push(change);
        else changesOf.set(reader, [change]);
      }
      // Nobody on the page reads it, or a derived state does and says so itself.
      if (first) {
        const note = { home: nameState(source, first), error: change.error };
        // An effect of this update that leads to the next pass of the same one.
        waiting.cause ??= origin().event;
        waiting.changes.push(note);
      }
      spent += now() - from;
    },
    started(g: Group, fn: (...args: any[]) => unknown, args: readonly unknown[]) {
      const from = now();
      if (count++ >= MAX_BARS) {
        isCut = true;
        halt();
        return onFull();
      }
      const why = reasonsOf(g, fn, args, changesOf.get(g) ?? [], nameState, false);
      changesOf.delete(g);
      const bar: Bar = { name: fn.name || nameOf(g), call: String(g.key), at: from - startedAt, ms: 0, why: "", inside: [] };
      reasons.set(bar, why);
      // Something that is put on the page for the first time has no update around it.
      (open.at(-1)?.bar.inside ?? (current ?? begin()).bars).push(bar);
      const since = now();
      spent += since - from;
      open.push({ g, bar, reasons: why, since, spent });
    },
    ended(g: Group) {
      const last = open.at(-1);
      if (last?.g !== g) return;
      open.pop();
      last.bar.ms = Math.max(0, now() - last.since - (spent - last.spent));
      if (!open.length && current) current.ms += last.bar.ms;
    },
  };

  const finish = async (): Promise<Recording> => {
    const ms = now() - startedAt;
    const homes = [...updates.flatMap(({ changes }) => changes.map(({ home }) => home)), ...[...reasons.values()].flat().map((reason) => (reason.kind === "state" ? reason.home : null))];
    const calls = [...new Set(homes.flatMap((home) => home?.call ?? []))];
    const stacks = [...new Set(updates.flatMap(({ changes }) => changes.map(({ error }) => error.stack ?? "")))];
    const answer = await askServer({ calls, stacks });
    const variables = new Map(calls.map((call, i) => [call, answer?.calls[i]?.variable ?? null]));
    const places = new Map(stacks.map((stack, i) => [stack, answer?.stacks[i]?.name ?? null]));

    const nameOfHome = (home: StateHome | null): string => {
      if (!home) return "a state";
      const start = home.call ? variables.get(home.call) : null;
      const name = [start && !/^[[{]/.test(start) ? start : null, ...home.path].filter(Boolean).join(".") || "a state";
      return home.owner ? `${name} of ${home.owner}` : name;
    };
    const textOf = (reason: Reason): string => {
      switch (reason.kind) {
        case "new": return "came onto the page";
        case "state": return `${nameOfHome(reason.home)} changed`;
        case "argument": return reason.isSame ? `${reason.name} is another object with the same content` : `${reason.name} changed`;
        case "local": return "a static CompositionLocal changed";
        default: return "was asked to";
      }
    };
    for (const [bar, why] of reasons) {
      bar.why = [...new Set(why.map(textOf))].join(", ");
      [bar.at, bar.ms] = [round(bar.at), round(bar.ms)];
    }
    const events: UserEvent[] = [];
    const indexOf = (event: UserEvent | null): number | null => {
      if (!event) return null;
      const known = events.findIndex(({ id }) => id === event.id);
      return known >= 0 ? known : events.push(event) - 1;
    };
    return {
      format: FORMAT, version: 1, page: location.pathname, madeAt: new Date().toISOString(), ms: round(ms), isCut,
      updates: updates.filter(({ bars }) => bars.length).map(({ at, ms: took, bars, changes, cause }) => ({
        event: indexOf(cause), at: round(at), ms: round(took), bars,
        changes: changes.map(({ home, error }) => ({ state: nameOfHome(home), place: places.get(error.stack ?? "") ?? null })),
      })),
      events: events.map((event) => ({ name: nameOfEvent(event), at: round(Math.max(0, event.at - startedAt)) })),
    };
  };

  return {
    get isRunning() { return stopWatching !== null; },
    start() {
      if (stopWatching) return;
      [spent, count, isCut, updates, open, current] = [0, 0, false, [], [], null];
      reasons = new Map();
      changesOf = new WeakMap();
      waiting = { cause: null, changes: [] };
      startedAt = now();
      stopWatching = watchRuntime(watcher);
    },
    async stop() {
      halt();
      return finish();
    },
  };
};
