import { MAX_ENTRIES, type FrameMessage, type LogEntry, type LogLevel, type Place } from "../messages.ts";
import { placeOfCall } from "./place.ts";
import { showValues } from "./show-value.ts";

const PAUSE_MS = 100;
const LEVELS: LogLevel[] = ["log", "info", "warn", "error", "debug"];

export type Note = (level: LogLevel, text: string, place?: Place) => void;

/** Sends what the program writes to the console, in bundles. The console of the browser gets it too. */
export const installConsole = (send: (message: FrameMessage) => void): Note => {
  let entries: LogEntry[] = [];
  let left = 0;
  const flush = () => {
    if (left) entries.push({ level: "warn", text: `${left} more lines came in the same moment and are not shown.` });
    send({ kind: "logs", entries });
    [entries, left] = [[], 0];
  };
  const note: Note = (level, text, place) => {
    if (!entries.length) setTimeout(flush, PAUSE_MS);
    if (entries.length < MAX_ENTRIES - 1) entries.push({ level, text, ...place });
    else left++;
  };
  for (const level of LEVELS) {
    const original = console[level].bind(console);
    console[level] = (...values: unknown[]) => {
      original(...values);
      // Finding the line is slow, and lines that are left out need none.
      if (entries.length < MAX_ENTRIES - 1) note(level, showValues(values), placeOfCall());
      else left++;
    };
  }
  return note;
};
