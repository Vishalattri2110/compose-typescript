import type { RealtimeNote } from "../../network/network-observer.ts";

export interface KeptNote extends RealtimeNote {
  id: number;
  at: number;
}
export interface RealtimeLog {
  /** The newest last. */
  readonly all: readonly KeptNote[];
  onChange: (() => void) | null;
  add(note: RealtimeNote): void;
  clear(): void;
}

const LIMIT = 300;
/** Together with the limit above, so a long evening does not fill the memory. */
const MAX_TEXT = 20_000;

/** The last messages of all realtime connections. */
export const createRealtimeLog = (): RealtimeLog => {
  let all: KeptNote[] = [];
  let next = 1;
  const log: RealtimeLog = {
    get all() { return all; },
    onChange: null,
    add(note) {
      const text = note.text && note.text.length > MAX_TEXT ? `${note.text.slice(0, MAX_TEXT)}…` : note.text;
      all = [...all.slice(1 - LIMIT), { ...note, text, id: next++, at: Date.now() }];
      log.onChange?.();
    },
    clear() {
      all = [];
      log.onChange?.();
    },
  };
  return log;
};
