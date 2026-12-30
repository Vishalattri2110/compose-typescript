/**
 * The slow kind of loop: an effect or a composable that starts itself again after every frame. The page works, only the
 * computer gets warm. It is reported once and not stopped.
 *
 * An animation looks the same from the outside, so a composable only counts when what it started is what wrote the state.
 */
import type { Group } from "../../runtime/composer.ts";
import type { Observer } from "../../runtime/state.ts";
import { watchRuntime } from "../runtime-watch.ts";
import { createCausedWork } from "./caused-work.ts";
import type { FindingStore } from "./finding-store.ts";
import { aroundOf, createLoopTrace, type LoopStep } from "./loop-trace.ts";
import { describeLoop, loopWords, nameAround } from "./loop-words.ts";

/** Before that nobody looks at a composable, so ordinary pages pay nothing. */
const RUNS_BEFORE = 10;
/** From here on it is looked at closely. */
const SUSPICIOUS_MS = 1000;
const REPORTED_MS = 2000;
/** The effect inside of a composable says more, so that one gets its turn first. */
const COMPOSABLE_MS = REPORTED_MS + 300;
/** A longer pause ends the row. */
const PAUSE_MS = 250;
const LEAST_RUNS = 40;

interface Row {
  since: number;
  last: number;
  count: number;
  probe: Probe | null;
  isDone: boolean;
}
interface Probe {
  /** What it started has changed something that starts it again. */
  isProven: boolean;
  /** False while the browser has had no time for anything else since the probe began. */
  isPageAlive: boolean;
  isInEvent: boolean;
  steps(): LoopStep[];
  stop(): void;
}

const startProbe = (g: Group, isEffect: boolean, giveUpMs: number): Probe => {
  const trace = createLoopTrace();
  const work = createCausedWork();
  const isAbove = (reader: Observer): boolean => {
    for (let parent: Group | null = g; parent; parent = parent.parent) if ((parent as Observer) === reader) return true;
    return false;
  };
  trace.start();
  const unwatch = watchRuntime({
    started: (other) => { if (!isEffect && other === g) work.begin(); },
    ended: (other) => { if (!isEffect && other === g) work.end(); },
    effect: (owner) => { if (isEffect) work[owner === g ? "begin" : "end"](); },
    changed(_source, readers) {
      if (![...readers].some(isAbove)) return;
      probe.isProven ||= work.isRunning;
      // Somebody drags something, or types.
      probe.isInEvent ||= globalThis.event !== undefined;
    },
  });
  const stop = (): void => {
    clearTimeout(timer);
    unwatch();
    work.close();
    trace.stop();
  };
  // It may end by itself, and then nobody comes back to it.
  const timer = setTimeout(stop, giveUpMs);
  const probe: Probe = { isProven: false, isPageAlive: false, isInEvent: false, steps: () => trace.stepsTo(g), stop };
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = () => {
    probe.isPageAlive = true;
    port1.close();
  };
  port2.postMessage(null);
  return probe;
};

const KEYED = /^(Launched|Disposable)Effect$/;
const ADVICE = {
  keyed: "Leave what the effect changes out of its keys, or change it only when the new value is another one.",
  other: "Change the state in an event handler, or in a LaunchedEffect with keys that stay the same.",
};

export interface RepeatedWork {
  stop(): void;
  /** After an edit, the same call may be reported again. */
  forget(): void;
}

export const watchRepeatedWork = (findings: FindingStore, now: () => number = () => performance.now(), giveUpMs = COMPOSABLE_MS): RepeatedWork => {
  const rows = new WeakMap<Group, Row>();
  /** By call in the code: a hundred rows of a list with the same mistake are one. */
  let reported = new Set<string>();

  const report = async (g: Group, probe: Probe, count: number): Promise<void> => {
    const id = `loop:${String(g.key)}`;
    if (reported.has(id)) return;
    const asked = reported;
    const [steps, around, isKeyed] = [probe.steps(), aroundOf(g), KEYED.test(g.fn?.name ?? "")];
    // Written in a timer, but one that this work has started.
    const isOwnFault = probe.isProven || !probe.isPageAlive;
    if (isOwnFault && steps.length === 1) steps[0].writer ??= around;
    const sentence = (name: string, chain: string): string =>
      `${name} ${isOwnFault ? "starts itself" : "is started"} again and again, ${count} times in two seconds.${chain && ` ${chain.replace(`${name} writes`, "It writes")}`}`;
    if (!probe.isPageAlive) {
      // Nothing can be drawn or asked anymore, but the console of the browser still works.
      reported.add(id);
      console.error(`The page has no time left to react. ${sentence(nameAround(around), loopWords(steps))}`);
      return;
    }
    const { known, words, place } = await describeLoop(steps);
    // Without a line of the app it is an animation of the framework, which may do that.
    if (asked !== reported || reported.has(id) || (!probe.isProven && !place)) return;
    reported.add(id);
    findings.put({ id, kind: "loop", cost: 0, words: sentence(nameAround(around, known), words), place, advice: isKeyed ? ADVICE.keyed : ADVICE.other });
  };

  const look = (g: Group, isEffect: boolean): void => {
    // Not a composable, or one that has only just begun.
    if (!(g.runs >= RUNS_BEFORE)) return;
    const at = now();
    let row = rows.get(g);
    if (!row || at - row.last > PAUSE_MS) {
      row?.probe?.stop();
      rows.set(g, (row = { since: at, last: at, count: 0, probe: null, isDone: false }));
    }
    row.last = at;
    row.count++;
    const lasted = at - row.since;
    if (row.isDone || lasted < SUSPICIOUS_MS) return;
    row.probe ??= startProbe(g, isEffect, giveUpMs);
    if (lasted < (isEffect ? REPORTED_MS : COMPOSABLE_MS) || row.count < LEAST_RUNS) return;
    const { probe, count } = row;
    row.isDone = true;
    row.probe = null;
    const isLoop = probe.isProven || !probe.isPageAlive || (isEffect && KEYED.test(g.fn?.name ?? "") && !probe.isInEvent);
    if (isLoop) {
      void report(g, probe, count);
      // The composables around it run because of it.
      for (let parent = g.parent; parent; parent = parent.parent) {
        const outer = rows.get(parent);
        if (!outer) continue;
        outer.isDone = true;
        outer.probe?.stop();
      }
    }
    probe.stop();
  };

  const stop = watchRuntime({
    pass(batch) { for (const g of batch) look(g, false); },
    effect(owner) { if (owner) look(owner, true); },
  });
  return { stop, forget: () => { reported = new Set(); } };
};
