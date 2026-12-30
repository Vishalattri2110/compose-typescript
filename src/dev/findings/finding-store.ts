import type { Group } from "../../runtime/composer.ts";
import type { Place } from "../panel/source-places.ts";

/** Something on this page that is worth a look. */
export interface Finding {
  /** Adding a finding with the same id takes the place of the one before. */
  id: string;
  /**
   * "error": something failed. "loop": something starts itself again and again. "memory": something stays although nothing needs it.
   * "waste": work for nothing. "access": some people cannot use it.
   */
  kind: "error" | "loop" | "memory" | "waste" | "access";
  /** Milliseconds that it took so far, measured or a rough guess. The most expensive one of a kind comes first. */
  cost: number;
  /** The cost in words, such as "12 ms so far" or "1.4 MB", when there is a number worth reading. */
  price?: string;
  /** One sentence: what happens. */
  words: string;
  /** One sentence: what to do about it. */
  advice?: string;
  /** The line to look at, when it is known. */
  place: Place | null;
  /** What it is about on the page. Weak, because what has left the page must not be kept. */
  group?: WeakRef<Group>;
}

export interface FindingStore {
  /** Errors first, then loops, memory, waste, and accessibility. */
  readonly all: readonly Finding[];
  put(finding: Finding): void;
  remove(id: string): void;
  clear(): void;
  /** Returns a function that stops it. */
  onChange(listener: () => void): () => void;
}

const ORDER: Finding["kind"][] = ["error", "loop", "memory", "waste", "access"];
/** Nobody reads more, and something that goes wrong in every frame must not fill the memory. */
const MAX_FINDINGS = 100;

export const createFindingStore = (): FindingStore => {
  const known = new Map<string, Finding>();
  const listeners = new Set<() => void>();
  let sorted: Finding[] | null = null;
  const changed = (): void => {
    sorted = null;
    for (const listener of [...listeners]) listener();
  };
  return {
    get all() {
      return (sorted ??= [...known.values()].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || b.cost - a.cost));
    },
    put(finding) {
      if (!known.has(finding.id) && known.size >= MAX_FINDINGS) return;
      known.set(finding.id, finding);
      changed();
    },
    remove(id) {
      if (known.delete(id)) changed();
    },
    clear() {
      if (!known.size) return;
      known.clear();
      changed();
    },
    onChange(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
};

/** Those of this page. The button and its menu show them. */
export const findings = createFindingStore();
