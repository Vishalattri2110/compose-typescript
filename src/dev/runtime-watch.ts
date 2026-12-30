/** The runtime tells one listener about each thing that happens. Several tools want to know, so they meet here. */
import { inspectLoops, inspectRuns, type Group, type LoopObserver, type RunObserver } from "../runtime/composer.ts";
import { observeChanges, observeReads, type ChangeObserver, type ReadObserver } from "../runtime/state.ts";

export interface RuntimeWatcher extends Partial<RunObserver>, Partial<LoopObserver> {
  changed?: ChangeObserver;
  read?: ReadObserver;
}

const watchers = new Set<RuntimeWatcher>();
type Name = keyof RuntimeWatcher;

const remove = (watcher: RuntimeWatcher): void => {
  if (watchers.delete(watcher)) install();
};
/** A mistake in a tool must not stop the page. */
const guarded = (watcher: RuntimeWatcher, name: Name): ((...args: any[]) => any) => (...args) => {
  try {
    return (watcher[name] as (...args: any[]) => any)(...args);
  } catch (error) {
    remove(watcher);
    console.error("A part of the developer tools stopped.", error);
  }
};
/** Null when nobody listens, so that the runtime has nothing to call. */
const all = (name: Name): ((...args: any[]) => void) | null => {
  const calls = [...watchers].filter((watcher) => watcher[name]).map((watcher) => guarded(watcher, name));
  if (calls.length < 2) return calls[0] ?? null;
  return (...args) => { for (const call of calls) call(...args); };
};
const noop = (): void => {};

const install = (): void => {
  const [started, ended, pass, effect] = (["started", "ended", "pass", "effect"] as const).map(all);
  inspectRuns(started || ended ? { started: started ?? noop, ended: ended ?? undefined } : null);
  const stopped = [...watchers].filter((watcher) => watcher.stopped).map((watcher) => guarded(watcher, "stopped"));
  inspectLoops(pass || effect || stopped.length ? {
    pass: pass ?? noop, effect: effect ?? noop, stopped: (g: Group) => stopped.map((call) => (call(g) as string | undefined) ?? "").join(""),
  } : null);
  observeChanges(all("changed"));
  observeReads(all("read"));
};

/** Returns a function that stops it. */
export const watchRuntime = (watcher: RuntimeWatcher): (() => void) => {
  watchers.add(watcher);
  install();
  return () => remove(watcher);
};
