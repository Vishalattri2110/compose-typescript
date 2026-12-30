import { currentGroup } from "../runtime/composer.ts";
import { DisposableEffect } from "../runtime/effects.ts";
import { markReported, tell } from "../runtime/failures.ts";
import { remember } from "../runtime/remember.ts";

export interface Job {
  cancel(): void;
}

/**
 * Runs the async work of a ViewModel. Everything is cancelled when the screen closes.
 * During HTML export launch() is held back: initial data should come from the page load().
 */
export class ViewModelScope {
  private readonly root = new AbortController();
  private waiting: (() => void)[] | null;

  constructor(deferred: boolean) {
    this.waiting = deferred ? [] : null;
  }

  launch(block: (signal: AbortSignal) => Promise<void> | void): Job {
    const job = new AbortController();
    const signal = AbortSignal.any([this.root.signal, job.signal]);
    const start = async () => {
      if (signal.aborted) return;
      try {
        await block(signal);
      } catch (e) {
        if (signal.aborted) return;
        tell(null, e, "event", false);
        markReported(e);
        throw e;
      }
    };
    if (this.waiting) this.waiting.push(() => void start());
    else void start();
    return { cancel: () => job.abort() };
  }

  /** @internal Called by rememberViewModel once the screen is visible in the browser. */
  activate(): void {
    const waiting = this.waiting ?? [];
    this.waiting = null;
    for (const start of waiting) start();
  }
  cancel(): void {
    this.root.abort();
  }
}

let creatingInComposition = false;

/** Base of every ViewModel: screen state and UI logic, without touching elements. */
export abstract class ViewModel {
  readonly viewModelScope = new ViewModelScope(creatingInComposition);

  /** Clean up resources outside viewModelScope. */
  protected onCleared(): void {}

  clear(): void {
    this.viewModelScope.cancel();
    this.onCleared();
  }
}

interface RememberViewModel {
  <T extends ViewModel>(create: () => T): T;
  <T extends ViewModel>(key1: unknown, create: () => T): T;
  <T extends ViewModel>(key1: unknown, key2: unknown, create: () => T): T;
  <T extends ViewModel>(key1: unknown, key2: unknown, key3: unknown, create: () => T): T;
}

/**
 * One ViewModel for as long as this screen is shown; cleared automatically on navigation. With keys, like remember(), another value
 * clears it and makes a new one:
 *
 *   const vm = rememberViewModel(taskId, () => new TaskViewModel(taskId));
 */
export const rememberViewModel: RememberViewModel = <T extends ViewModel>(...args: unknown[]): T => {
  currentGroup("rememberViewModel()");
  const create = args[args.length - 1] as () => T;
  const viewModel = remember(...args.slice(0, -1), () => {
    creatingInComposition = true;
    try {
      return create();
    } finally {
      creatingInComposition = false;
    }
  });
  DisposableEffect(viewModel, () => {
    viewModel.viewModelScope.activate();
    return () => viewModel.clear();
  });
  return viewModel;
};
