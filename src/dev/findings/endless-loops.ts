/** Recomposition that is stopped after too many passes in a row: which state goes round, and who writes it. */
import { watchRuntime } from "../runtime-watch.ts";
import { createLoopTrace, type LoopStep } from "./loop-trace.ts";
import { loopWords } from "./loop-words.ts";

/** Noting every read and write takes time, so only the last passes do. */
const NOTED_PASSES = 10;

let latest: { words: string; steps: LoopStep[] } | null = null;
/** For the message of the error with which the runtime stopped: the steps, and the message without them. */
export const loopOf = (message: string): { start: string; steps: LoopStep[] } | null =>
  latest && message.endsWith(latest.words) ? { start: message.slice(0, -latest.words.length), steps: latest.steps } : null;

export const watchEndlessLoops = (): (() => void) => {
  const trace = createLoopTrace();
  return watchRuntime({
    isNeeded: true,
    pass(_batch, left) {
      if (left !== NOTED_PASSES) return;
      trace.start();
      // All passes run in one go, so this comes after the last one.
      queueMicrotask(trace.stop);
    },
    stopped(g) {
      const steps = trace.stepsTo(g);
      const words = loopWords(steps);
      latest = words ? { words, steps } : null;
      return words;
    },
  });
};
