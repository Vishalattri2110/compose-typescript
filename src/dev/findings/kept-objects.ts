/**
 * ViewModels that nothing should refer to anymore, but something does. A page cannot start the garbage collector and cannot ask what
 * refers to an object. It can notice that objects of the same age are gone and this one is not.
 */
import { ViewModel } from "../../viewmodel/view-model.ts";
import type { Group } from "../../runtime/composer.ts";
import { isValueCall, rootsOf } from "../panel/composables.ts";
import { findRouter } from "../panel/page-view.ts";
import { callsTo, type Call } from "./app-places.ts";
import { visitNow } from "./started-work.ts";

/** Collected twice, because the first round may have begun before the object was let go. */
const ROUNDS = 2;
const LEAST = 2;

interface Watched {
  object: WeakRef<ViewModel>;
  name: string;
  /** The remember() that had it. */
  id: string;
  calls: Call[];
  visit: string;
  /** As old as the object, so they go in the same round. */
  companions: object[];
  /** The one that was let go last. */
  latest: WeakRef<object> | null;
}
export interface KeptObjects {
  id: string;
  name: string;
  calls: Call[];
  visit: string;
  /** How many are still there, out of how many that are over. */
  count: number;
  of: number;
}

const isCleared = (viewModel: ViewModel): boolean => viewModel.viewModelScope["root"].signal.aborted;
/** What retain() keeps for the back button may refer to anything on its page. */
const isPageRetained = (visit: string): boolean => findRouter()?.entries.retained["buckets"].has(visit) ?? false;

/** Every ViewModel that a composable remembers, with the outermost group that has it. */
export const viewModelsOnPage = (): { viewModel: ViewModel; from: Group }[] => {
  const found = new Map<ViewModel, Group>();
  const visit = (g: Group): void => {
    const value: unknown = isValueCall(g) ? g.result : null;
    if (value instanceof ViewModel && !found.has(value)) found.set(value, g);
    for (const child of g.children) visit(child);
  };
  for (const root of rootsOf()) visit(root);
  return [...found].map(([viewModel, from]) => ({ viewModel, from }));
};

export const watchKeptObjects = () => {
  let watched: Watched[] = [];
  let known = new WeakSet<ViewModel>();
  const ended = new Map<string, number>();

  return {
    /** Looks through the page for what is new. */
    look(): void {
      for (const { viewModel, from } of viewModelsOnPage()) {
        if (known.has(viewModel)) continue;
        known.add(viewModel);
        const { name } = viewModel.constructor;
        const key = String(from.key);
        watched.push({
          object: new WeakRef(viewModel), name, id: `${key}:${name}`, calls: [{ key, name, writtenIn: null }, ...callsTo(from)],
          visit: visitNow(), companions: Array.from({ length: ROUNDS }, () => ({})), latest: null,
        });
      }
    },
    /** What is probably still in memory. */
    check(): KeptObjects[] {
      const kept = new Map<string, KeptObjects>();
      watched = watched.filter((each) => {
        const object = each.object.deref();
        const isOver = !object || isCleared(object);
        if (isOver && !each.latest && !isPageRetained(each.visit)) {
          ended.set(each.id, (ended.get(each.id) ?? 0) + 1);
          each.latest = new WeakRef(each.companions.pop()!);
        } else if (object && each.latest && !each.latest.deref() && each.companions.length) each.latest = new WeakRef(each.companions.pop()!);
        if (!object || !each.latest || each.latest.deref() || each.companions.length) return object !== undefined;
        const { id, name, calls, visit } = each;
        kept.set(id, { id, name, calls, visit, count: (kept.get(id)?.count ?? 0) + 1, of: ended.get(id) ?? 1 });
        return true;
      });
      return [...kept.values()].filter(({ count }) => count >= LEAST);
    },
    forget(): void {
      watched = [];
      known = new WeakSet();
      ended.clear();
    },
  };
};
