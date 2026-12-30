/**
 * Counts runs for nothing from the start of the page: composables that ran again only because an argument is another object with
 * the same content. Kept per call in the code and not per composable on the page, so a long list costs no more than a short one.
 */
import { isForcing, type Group } from "../../runtime/composer.ts";
import { isEffect } from "../panel/composables.ts";
import { changedArguments } from "../panel/run-reasons.ts";
import { askServer, type Place } from "../panel/source-places.ts";
import { watchRuntime } from "../runtime-watch.ts";
import type { FindingStore } from "./finding-store.ts";

/** Once or twice does no harm. */
const WORTH_TELLING = 10;
/** Comparing arguments takes time as well. After this much of it, nothing is compared for a second. */
const BUDGET_MS = 2;
const REST_MS = 1000;

interface Wasted {
  name: string;
  /** Arguments that were another object. */
  names: Set<string>;
  count: number;
  /** Some runs were not compared, so there may have been more. */
  isAtLeast: boolean;
  ms: number;
  /** Undefined until somebody asked, and null while there is no answer. False for a call that is not in the app: nobody here can repair it. */
  place: Place | null | false | undefined;
}

const placeOfCall = async (call: string): Promise<Place | null | false> => {
  const answer = await askServer({ files: true, calls: [call] });
  if (answer?.files?.[call.split(":")[0]]?.origin !== "app") return false;
  return answer.calls[0]?.place ?? null;
};

export const keepAdvice = (names: readonly string[]): string =>
  `Keep ${names.join(" and ")} with remember(), or make ${names.length > 1 ? "them" : "it"} outside of the composable, and these runs go away.`;

export interface WastedRuns {
  stop(): void;
  /** After an edit, counting starts over. */
  forget(): void;
}

/** `now` measures the cost and also what the comparing takes, so a clock that stands still never runs out of budget. */
export const watchWastedRuns = (findings: FindingStore, now: () => number = () => performance.now()): WastedRuns => {
  let calls = new Map<string, Wasted>();
  /** Wasted runs that have not ended yet. */
  let running: { g: Group; wasted: Wasted; since: number }[] = [];
  let spent = 0;
  let isResting = false;
  const changed = new Set<string>();

  const tell = (): void => {
    for (const call of changed) {
      const wasted = calls.get(call);
      if (!wasted?.place) continue;
      const names = [...wasted.names];
      findings.put({
        id: `waste:${call}`, kind: "waste", cost: wasted.ms, place: wasted.place, advice: keepAdvice(names),
        words: `${wasted.name} ran ${wasted.isAtLeast ? "at least " : ""}${wasted.count} times for nothing: ${names.join(" and ")} ${names.length > 1 ? "are other objects" : "is another object"} with the same content.`,
      });
    }
    changed.clear();
  };
  const count = async (call: string, wasted: Wasted): Promise<void> => {
    if (!changed.size) setTimeout(tell, 500);
    changed.add(call);
    if (wasted.place !== undefined) return;
    wasted.place = null;
    wasted.place = await placeOfCall(call);
    if (wasted.place && calls.get(call) === wasted) {
      changed.add(call);
      tell();
    }
  };

  const stop = watchRuntime({
    started(g, fn, args) {
      // A state, a static CompositionLocal, or new code is reason enough. The rest came because of its arguments.
      // An effect compares its keys itself.
      if (!g.composed || g.dirty || g.fn !== fn || isForcing() || isEffect(g)) return;
      if (isResting) {
        const known = calls.get(String(g.key));
        if (known) known.isAtLeast = true;
        return;
      }
      const at = now();
      const reasons = changedArguments(g, fn, args);
      const names = reasons.flatMap((reason) => (reason.kind === "argument" && reason.isSame ? [reason.name] : []));
      const since = now();
      spent += since - at;
      if (spent > BUDGET_MS) {
        isResting = true;
        setTimeout(() => { [isResting, spent] = [false, 0]; }, REST_MS);
      }
      if (!names.length || names.length < reasons.length) return;
      const call = String(g.key);
      let wasted = calls.get(call);
      if (!wasted) calls.set(call, (wasted = { name: fn.name || "(content)", names: new Set(), count: 0, isAtLeast: false, ms: 0, place: undefined }));
      for (const name of names) wasted.names.add(name);
      wasted.count++;
      running.push({ g, wasted, since });
      if (wasted.count >= WORTH_TELLING && wasted.place !== false) void count(call, wasted);
    },
    ended(g) {
      if (!running.length || running.at(-1)!.g !== g) return;
      const { wasted, since } = running.pop()!;
      wasted.ms += now() - since;
    },
  });
  return {
    stop,
    forget() {
      calls = new Map();
      running = [];
      changed.clear();
    },
  };
};
