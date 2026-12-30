/** What the frame with the result says. It runs code of anybody, so nothing in here can be believed, only shown as text. */
export type LogLevel = "log" | "info" | "warn" | "error" | "debug";
export interface Place { line?: number; column?: number }
export interface LogEntry extends Place { level: LogLevel; text: string }
export type FrameMessage =
  | { kind: "ready" }
  | { kind: "answer" }
  | { kind: "logs"; entries: LogEntry[] }
  | ({ kind: "error"; message: string } & Place)
  /** The guard ended a loop. */
  | ({ kind: "stopped"; message: string } & Place);

/** What the frame hears after the first message. */
export type PageMessage = { kind: "ask" } | { kind: "colors"; mode: "system" | "light" | "dark" };

/** The first one, with the channel for all others. */
export interface Start {
  /** The names that something is imported by, and its code. */
  files: [names: string[], code: string][];
  mode: "system" | "light" | "dark";
}

export const MAX_TEXT = 4000;
export const MAX_ENTRIES = 100;
const LEVELS: readonly unknown[] = ["log", "info", "warn", "error", "debug"] satisfies LogLevel[];

type Unknown = Record<string, unknown>;
const isObject = (value: unknown): value is Unknown => typeof value === "object" && value !== null;
const readText = (value: unknown): string => (typeof value === "string" ? value.slice(0, MAX_TEXT) : "");
const readCount = (value: unknown): number | undefined => (Number.isSafeInteger(value) && (value as number) > 0 ? (value as number) : undefined);
const readPlace = ({ line, column }: Unknown): Place => ({ line: readCount(line), column: readCount(column) });

/** Takes only what is known, in the size that is allowed. null for anything else. */
export const readMessage = (data: unknown): FrameMessage | null => {
  if (!isObject(data)) return null;
  switch (data.kind) {
    case "ready":
    case "answer": return { kind: data.kind };
    case "error":
    case "stopped": return { kind: data.kind, message: readText(data.message) || "Something went wrong.", ...readPlace(data) };
    case "logs": {
      if (!Array.isArray(data.entries)) return null;
      const entries = data.entries.slice(0, MAX_ENTRIES).filter(isObject);
      return { kind: "logs", entries: entries.map((entry) => ({ level: LEVELS.includes(entry.level) ? (entry.level as LogLevel) : "log", text: readText(entry.text), ...readPlace(entry) })) };
    }
    default: return null;
  }
};
