/** Lists, maps, and sets in a state that get one entry after the other and never lose one. */
import { peekState, type Source } from "../../runtime/state.ts";
import { SnapshotStateMap } from "../../runtime/state-map.ts";
import { SnapshotStateSet } from "../../runtime/state-set.ts";
import { watchRuntime } from "../runtime-watch.ts";
import { appPlaces, type AppPlaces } from "./app-places.ts";
import type { FindingStore } from "./finding-store.ts";

/** More than anybody scrolls to or types in, so something adds them by itself. */
const MANY_ENTRIES = 1000;
const MANY_CHANGES = 200;

interface Growth {
  size: number;
  /** How often it got larger. */
  times: number;
  /** The id of what was told about it. */
  told: string | null;
  /** It has lost entries before, so somebody takes care of it. */
  isKept: boolean;
}
export interface GrowingState {
  stop(): void;
  forget(): void;
}

const collections = new WeakMap<Source, WeakRef<ReadonlyMap<unknown, unknown> | ReadonlySet<unknown>>>();
/** A map does not tell its size without being read, and its source does not know it. */
const sizeWithoutReading = (collection: object): number =>
  collection instanceof Map ? (Object.getOwnPropertyDescriptor(Map.prototype, "size")!.get!.call(collection) as number) : (Object.getOwnPropertyDescriptor(Set.prototype, "size")!.get!.call(collection) as number);
const noteCollections = (): (() => void) => {
  const undo = ([[SnapshotStateMap, "set"], [SnapshotStateMap, "putAll"], [SnapshotStateSet, "add"], [SnapshotStateSet, "addAll"]] as const).map(([type, name]) => {
    const methods = type.prototype as unknown as Record<string, (...args: unknown[]) => unknown>;
    const original = methods[name];
    methods[name] = function (this: SnapshotStateMap<unknown, unknown> | SnapshotStateSet<unknown>, ...args) {
      const { source } = this as unknown as { source?: Source };
      if (source && !collections.has(source)) collections.set(source, new WeakRef(this));
      return original.apply(this, args);
    };
    return () => { methods[name] = original; };
  });
  return () => undo.forEach((each) => each());
};

const sizeOf = (source: Source): number | null => {
  if (source.sizeOf) return source.sizeOf();
  const collection = collections.get(source)?.deref();
  if (collection) return sizeWithoutReading(collection);
  const value = peekState(source)?.value;
  return Array.isArray(value) ? value.length : value instanceof Map || value instanceof Set ? value.size : null;
};

export const watchGrowingState = (findings: FindingStore, places: AppPlaces = appPlaces): GrowingState => {
  let known = new WeakMap<Source, Growth>();

  const tell = async (growth: Growth, stack: string): Promise<void> => {
    const { size, times } = growth;
    const place = await places.stack(stack);
    if (!place || growth.isKept) return;
    growth.told = `memory:grows:${place.name}`;
    findings.put({
      id: growth.told, kind: "memory", cost: size, price: `${size} entries`, place,
      words: `A state only gets larger: ${size} entries after ${times} changes, and none was ever taken out.`,
      advice: "Drop the oldest entries at some number, or keep only what the page shows.",
    });
  };

  const undo = noteCollections();
  const unwatch = watchRuntime({
    changed(source) {
      // The states of a page are mostly single values, and what is derived follows from another one.
      const size = sizeOf(source);
      if (size === null || peekState(source)?.isDerived) return;
      const growth = known.get(source);
      if (!growth) return void known.set(source, { size, times: 0, told: null, isKept: false });
      if (size < growth.size) {
        growth.isKept = true;
        if (growth.told) findings.remove(growth.told);
      }
      if (growth.isKept || size === growth.size) return;
      growth.size = size;
      growth.times++;
      if (growth.told !== null || size < MANY_ENTRIES || growth.times < MANY_CHANGES) return;
      growth.told = "";
      void tell(growth, new Error().stack ?? "");
    },
  });
  return {
    stop() {
      unwatch();
      undo();
    },
    forget: () => { known = new WeakMap(); },
  };
};
