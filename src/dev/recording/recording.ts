/** What a recording is: plain data, so that it can be saved as a file and opened on another computer. */
export interface Bar {
  name: string;
  /** Key of the call. Leads to its line for as long as the code stays the same. */
  call: string;
  /** Milliseconds since the recording started, and how long it took with everything inside. */
  at: number;
  ms: number;
  /** Why it ran, in words. */
  why: string;
  inside: Bar[];
}
export interface Change {
  /** Such as "messages of ChatPage". */
  state: string;
  /** "src/pages/chat.ts:16:9", or null when no line of the app did it. */
  place: string | null;
}
/** Everything that ran in one go. */
export interface Update {
  /** Index in `events`, or null when nobody pressed anything. */
  event: number | null;
  at: number;
  ms: number;
  changes: Change[];
  bars: Bar[];
}
export interface Recording {
  format: typeof FORMAT;
  version: 1;
  /** Path of the page, without what is behind the question mark. */
  page: string;
  madeAt: string;
  ms: number;
  /** There was more than fits. */
  isCut: boolean;
  events: { name: string; at: number }[];
  updates: Update[];
}
export const FORMAT = "compose-typescript recording";
export const MAX_BARS = 20_000;

export function* barsIn(bars: readonly Bar[]): Generator<Bar> {
  for (const bar of bars) {
    yield bar;
    yield* barsIn(bar.inside);
  }
}
export const ownTime = ({ ms, inside }: Bar): number => Math.max(0, ms - inside.reduce((sum, bar) => sum + bar.ms, 0));

const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;
const isText = (value: unknown): value is string => typeof value === "string" && value.length < 2000;
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isListOf = <T>(value: unknown, is: (each: unknown) => each is T): value is T[] => Array.isArray(value) && value.every(is);

/** Anybody can have made the file, so nothing in it is taken for granted. Null when it is no recording. */
export const readRecording = (text: string): Recording | null => {
  let left = MAX_BARS;
  const isBar = (depth: number) => (value: unknown): value is Bar =>
    left-- > 0 && depth < 500 && isObject(value) && isText(value.name) && isText(value.call) && isNumber(value.at) && isNumber(value.ms) && isText(value.why) && isListOf(value.inside, isBar(depth + 1));
  const isChange = (value: unknown): value is Change => isObject(value) && isText(value.state) && (value.place === null || isText(value.place));
  const isEvent = (value: unknown): value is Recording["events"][number] => isObject(value) && isText(value.name) && isNumber(value.at);
  let read: unknown;
  try {
    read = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(read) || read.format !== FORMAT || read.version !== 1) return null;
  const { page, madeAt, ms, isCut, events, updates } = read;
  if (!isText(page) || !isText(madeAt) || Number.isNaN(Date.parse(madeAt)) || !isNumber(ms) || typeof isCut !== "boolean" || !isListOf(events, isEvent)) return null;
  const isUpdate = (value: unknown): value is Update =>
    isObject(value) && (value.event === null || (isNumber(value.event) && value.event in events)) && isNumber(value.at) && isNumber(value.ms) && isListOf(value.changes, isChange) && isListOf(value.bars, isBar(0));
  return isListOf(updates, isUpdate) ? { format: FORMAT, version: 1, page, madeAt, ms, isCut, events, updates } : null;
};

export interface Compared {
  name: string;
  runs: [before: number, after: number];
  /** Without the composables inside. */
  ms: [before: number, after: number];
}
/** By name, because lines and keys are other ones after an edit. What changed most comes first. */
export const compareRecordings = (before: Recording, after: Recording): Compared[] => {
  const rows = new Map<string, Compared>();
  for (const [side, { updates }] of [before, after].entries()) {
    for (const { bars } of updates) for (const bar of barsIn(bars)) {
      let row = rows.get(bar.name);
      if (!row) rows.set(bar.name, (row = { name: bar.name, runs: [0, 0], ms: [0, 0] }));
      row.runs[side]++;
      row.ms[side] += ownTime(bar);
    }
  }
  const difference = ([a, b]: [number, number]): number => Math.abs(a - b);
  return [...rows.values()].sort((a, b) => difference(b.ms) - difference(a.ms) || difference(b.runs) - difference(a.runs));
};
