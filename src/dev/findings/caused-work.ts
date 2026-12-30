/**
 * Tells whether something that happens later was started by a certain piece of work. Browsers do not say so: a callback of
 * requestAnimationFrame() has a stack of its own. While the work runs, functions that put something off are replaced by ones that
 * remember it. Only used for a moment, for work that already looks like a loop.
 */
const NAMES = ["setTimeout", "requestAnimationFrame", "queueMicrotask"] as const;
type Later = (callback: (...args: unknown[]) => unknown, ...rest: unknown[]) => unknown;

export interface CausedWork {
  /** The work starts now. */
  begin(): void;
  end(): void;
  /** True inside of what it started, also after an `await` there. */
  readonly isRunning: boolean;
  close(): void;
}

export const createCausedWork = (): CausedWork => {
  const page = globalThis as unknown as Record<string, Later>;
  let originals: Partial<Record<string, Later>> | null = null;
  let replaced: Partial<Record<string, Later>> = {};
  let running = 0;
  let isClosed = false;
  const { port1, port2 } = new MessageChannel();
  // A message comes after every promise that the callback has settled.
  port1.onmessage = () => { running--; };

  return {
    begin() {
      if (originals || isClosed) return;
      originals = {};
      replaced = {};
      for (const name of NAMES) {
        const original = page[name];
        if (typeof original !== "function") continue;
        originals[name] = original;
        page[name] = replaced[name] = (callback, ...rest) => original.call(globalThis, typeof callback !== "function" ? callback : (...args: unknown[]) => {
          running++;
          port2.postMessage(null);
          return callback(...args);
        }, ...rest);
      }
    },
    end() {
      for (const [name, original] of Object.entries(originals ?? {})) if (page[name] === replaced[name]) page[name] = original!;
      originals = null;
    },
    get isRunning() { return running > 0; },
    close() {
      isClosed = true;
      this.end();
      port1.close();
    },
  };
};
