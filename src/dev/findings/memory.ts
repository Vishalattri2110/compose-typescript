/** Puts among the findings what stays alive after its page is gone. */
import { watchRuntime } from "../runtime-watch.ts";
import { appPlaces } from "./app-places.ts";
import type { FindingStore } from "./finding-store.ts";
import { watchKeptObjects } from "./kept-objects.ts";
import { LEFT_ADVICE, findLeftWork, leftWords, stackOf } from "./left-work.ts";
import type { StartedWork, StartedWorkWatch } from "./started-work.ts";

/** After the page has come to rest. */
const CHECK_MS = 1500;
/** What is still there one check later was not about to end. */
const GRACE_MS = 1000;
/** The browser collects when it likes, so this is looked at now and then. */
const LATER_MS = 15_000;

export interface MemoryWatch {
  /** For tests. */
  check(): Promise<boolean>;
  stop(): void;
  forget(): void;
}

export const watchMemory = (findings: FindingStore, work: StartedWorkWatch): MemoryWatch => {
  let since = new WeakMap<StartedWork, number>();
  const objects = watchKeptObjects();
  let told = new Set<string>();
  /** Goes up with every edit, so that an answer about the code before it is not shown anymore. */
  let version = 0;

  /** Returns whether it is worth looking again soon. */
  const check = async (): Promise<boolean> => {
    const startedAt = version;
    objects.look();
    const now = new Set<string>();
    const { left, isWaiting } = findLeftWork(work, since, performance.now(), GRACE_MS);
    const kept = objects.check();
    for (const each of left) {
      // Without a line of the app it is the framework or a tool, and nobody here can repair it.
      const place = await appPlaces.stack(stackOf(each.latest));
      if (startedAt !== version) return false;
      if (!place) continue;
      const id = `memory:${each.latest.kind}:${place.name}`;
      now.add(id);
      findings.put({ id, kind: "memory", cost: each.count, price: `${each.count} left`, words: leftWords(each), advice: LEFT_ADVICE[each.latest.kind], place });
    }
    for (const { id: key, name, calls, count, of } of kept) {
      const call = await appPlaces.callOf(calls);
      if (startedAt !== version) return false;
      if (!call) continue;
      const id = `memory:object:${key}`;
      now.add(id);
      const why = left.find(({ latest }) => latest.ownerName === call.inside || calls.some((each) => each.name === latest.ownerName));
      findings.put({
        id, kind: "memory", cost: count, price: `${count} left`, place: call.place,
        words: `${count} of ${of} ${name} are probably still in memory, although their pages are gone.`,
        advice: `${why ? `Probably because of what goes on in ${why.latest.ownerName}, see there.` : "Something still refers to them, such as a list outside of the page or a function that was handed to something that stays."} To be sure, take a heap snapshot in the Memory tab of Chrome, look for ${name}, and open “Retainers”.`,
      });
    }
    for (const id of told) if (!now.has(id)) findings.remove(id);
    told = now;
    return isWaiting;
  };

  let timer: ReturnType<typeof setTimeout> | null = null;
  let isSoon = false;
  const plan = (soon: boolean): void => {
    if (isSoon) return;
    clearTimeout(timer ?? undefined);
    isSoon = soon;
    timer = setTimeout(() => {
      isSoon = false;
      void check().then(plan);
    }, soon ? CHECK_MS : LATER_MS);
  };
  // Something can only leave the page when something else runs.
  const unwatch = watchRuntime({ pass: () => plan(true) });
  plan(true);

  return {
    check,
    stop() {
      unwatch();
      clearTimeout(timer ?? undefined);
    },
    forget() {
      version++;
      since = new WeakMap();
      told = new Set();
      objects.forget();
      work.forget();
    },
  };
};
