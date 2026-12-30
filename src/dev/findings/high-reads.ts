/**
 * A state that is read too high up: a composable reads it, runs again with every change, and asks all of its children whether they
 * have to run as well, although only one of them needs the value.
 */
import { isForcing, type Group } from "../../runtime/composer.ts";
import type { Observer, Source } from "../../runtime/state.ts";
import { isComposable, isEffect, nameOf } from "../panel/composables.ts";
import { changedArguments } from "../panel/run-reasons.ts";
import { createStateNames, type StateHome } from "../panel/state-names.ts";
import { askServer } from "../panel/source-places.ts";
import { watchRuntime } from "../runtime-watch.ts";
import { appPlaces, callsTo, type AppPlaces, type Call } from "./app-places.ts";
import type { FindingStore } from "./finding-store.ts";
import { stateName } from "./loop-words.ts";

/** Fewer children than that are asked in no time, unless they turn out to be slow. */
const MANY = 200;
const SOME = 50;
const SLOW_MS = 2;
const WORTH_TELLING = 10;
/** Looking at what ran takes time as well. After this much of it, nothing is looked at for a second. */
const BUDGET_MS = 3;
const REST_MS = 1000;

interface Read {
  calls: Call[];
  home: StateHome | null;
  /** What needed the value. Empty when the change made no difference to any child. */
  needing: Map<string, string>;
  /** More than one child needed it at least once, so it is read at the right place. */
  isShared: boolean;
  /** Children that were asked for nothing, the last time. */
  others: number;
  count: number;
  /** Some runs were not looked at, so there may have been more. */
  isAtLeast: boolean;
  ms: number;
  group: WeakRef<Group>;
}
interface Running {
  g: Group;
  sources: Source[];
  since: number;
  /** Composables inside that ran, and whether they had to. */
  ran: Map<Group, boolean>;
}

export interface HighReads {
  stop(): void;
  forget(): void;
}

/** Counts what a run of `g` has asked, and finds what needed it: the outermost ones with another value. */
const look = (g: Group, ran: ReadonlyMap<Group, boolean>): { others: number; needing: Group[] } => {
  const found = { others: 0, needing: [] as Group[] };
  const visit = (parent: Group): void => {
    for (const child of parent.children) {
      if (child.isSlot) continue;
      if (!isComposable(child)) visit(child);
      else if (isEffect(child)) continue;
      else if (!ran.has(child)) found.others++;
      else if (ran.get(child)) found.needing.push(child);
      else visit(child); // it only hands on its content, such as a Column
    }
  };
  visit(g);
  return found;
};

export const watchHighReads = (findings: FindingStore, now: () => number = () => performance.now(), places: AppPlaces = appPlaces): HighReads => {
  let reads = new Map<string, Read>();
  let changes = new WeakMap<Observer, Set<Source>>();
  const nameState = createStateNames();
  let running: Running | null = null;
  let spent = 0;
  let isResting = false;
  const changed = new Set<string>();

  const tell = async (): Promise<void> => {
    const told = [...changed].flatMap((id) => reads.get(id) ?? []);
    changed.clear();
    for (const read of told) {
      const { calls, home, needing, others, ms } = read;
      const call = await places.callOf(calls);
      const count = `${read.isAtLeast ? "at least " : ""}${read.count}`;
      if (!call) continue;
      const variable = home?.call ? ((await askServer({ calls: [home.call] }))?.calls[0]?.variable ?? null) : null;
      const state = stateName(home, undefined, { files: {}, places: new Map(), variables: new Map(home?.call ? [[home.call, variable]] : []) });
      // Forgotten, or proven wrong, while the server was asked.
      if (reads.get(idOf(read)) !== read || read.isShared) continue;
      const name = call.inside ? `${call.name} in ${call.inside}` : call.name;
      const [only] = needing.values();
      findings.put({
        id: `waste:read:${idOf(read)}`, kind: "waste", cost: ms, price: `${Math.round(ms)} ms so far`, place: call.place, group: read.group,
        words: needing.size
          ? `${name} reads ${state}, and only ${only} needs it. ${others} others are asked every time, ${count} times so far.`
          : `${name} reads ${state}, but nothing in it changed ${count} times. ${others} composables are asked every time.`,
        advice: needing.size
          ? `Read ${state} inside of ${only}: hand over the state itself, or a function that reads it, and not its value. When it is one entry of a list, give each entry a state of its own.`
          : `Read what matters through derivedStateOf(), such as whether a limit is reached. Then only a change of that runs ${name} again.`,
      });
    }
  };
  const idOf = ({ calls, home }: Pick<Read, "calls" | "home">): string => `${calls[0]?.key}|${home ? `${home.call ?? home.owner}.${home.path.join(".")}` : "?"}`;

  const note = ({ g, sources, since, ran }: Running): void => {
    const at = now();
    const { others, needing } = look(g, ran);
    // Rows of a list are one call. That one of them has changed is as good as one child.
    const names = new Map(needing.map((child) => [String(child.key), nameOf(child)]));
    if (others >= SOME) {
      const home = nameState(sources[0], g);
      const calls = callsTo(g);
      const id = idOf({ calls, home });
      let read = reads.get(id);
      if (!read) reads.set(id, (read = { calls, home, needing: names, isShared: false, others, count: 0, isAtLeast: false, ms: 0, group: new WeakRef(g) }));
      for (const [key, name] of names) read.needing.set(key, name);
      Object.assign(read, { others, count: read.count + 1, ms: read.ms + at - since, group: new WeakRef(g) });
      read.isShared ||= needing.length > 1 || read.needing.size > 1;
      if (read.isShared) findings.remove(`waste:read:${id}`);
      else if (read.count >= WORTH_TELLING && (others >= MANY || read.ms / read.count >= SLOW_MS)) {
        if (!changed.size) setTimeout(() => void tell(), 500);
        changed.add(id);
      }
    }
    spent += now() - at;
    if (spent > BUDGET_MS) {
      isResting = true;
      setTimeout(() => { [isResting, spent] = [false, 0]; }, REST_MS);
    }
  };

  const stop = watchRuntime({
    changed(source, readers) {
      for (const reader of readers) {
        if (!("restartable" in reader)) continue;
        const known = changes.get(reader);
        if (known) known.add(source);
        else changes.set(reader, new Set([source]));
      }
    },
    started(g, fn, args) {
      if (running) {
        // A function is only handed on. Another value is what somebody needs, and a state that it reads itself as well.
        if (isComposable(g)) running.ran.set(g, !g.composed || g.dirty || changedArguments(g, fn, args).some((reason) => reason.kind !== "argument" || !reason.isFunction));
        return;
      }
      const sources = changes.get(g);
      changes.delete(g);
      if (!sources || !g.composed || !g.dirty || !isComposable(g) || isForcing()) return;
      if (isResting) {
        for (const read of reads.values()) if (read.group.deref() === g) read.isAtLeast = true;
        return;
      }
      running = { g, sources: [...sources], since: now(), ran: new Map() };
    },
    ended(g) {
      if (running?.g !== g) return;
      const done = running;
      running = null;
      if (g.composed) note(done);
    },
  });
  return {
    stop,
    forget() {
      reads = new Map();
      changes = new WeakMap();
      changed.clear();
      running = null;
    },
  };
};
