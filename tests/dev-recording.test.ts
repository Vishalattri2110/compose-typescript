import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NOBODY } from "../src/dev/findings/started-work.ts";
import { createRecorder } from "../src/dev/recording/recorder.ts";
import { barsIn, compareRecordings, ownTime, readRecording, type Recording } from "../src/dev/recording/recording.ts";
import { watchRuntime } from "../src/dev/runtime-watch.ts";
import { Column, flushSync, mutableStateOf, remember, renderComposable, type Composition, type MutableState } from "../src/framework.ts";
import { Text } from "../src/ui/index.ts";
import { answerLikeDevServer } from "./dev-server-answers.ts";

let app: Composition;
let count: MutableState<number>;
const Badge = ({ value }: { value: number }) => Text(`badge ${value}`);
const Page = () => {
  count = remember(() => mutableStateOf(0));
  Badge({ value: count.value });
  Column({}, () => Text("still"));
};
beforeEach(() => {
  answerLikeDevServer();
  app = renderComposable(document.createElement("div"), () => Page());
});
afterEach(() => {
  app.dispose();
  vi.restoreAllMocks();
});
const click = { id: 1, type: "click", target: "“Add”", at: 0 };
const record = async (changes: number): Promise<Recording> => {
  let time = 0;
  const recorder = createRecorder({ origin: () => ({ ...NOBODY, event: click }), onFull() {}, now: () => time++ });
  recorder.start();
  for (let i = 0; i < changes; i++) {
    count.value++;
    flushSync();
  }
  return recorder.stop();
};

describe("a recording", () => {
  it("has what ran inside of what, why, and which click led to it", async () => {
    const { events, updates, page } = await record(2);
    expect(page).toBe(location.pathname);
    expect(events).toEqual([{ name: "click on “Add”", at: 0 }]);
    expect(updates).toHaveLength(2);
    const [{ event, changes, bars, ms }] = updates;
    expect([event, changes]).toEqual([0, [{ state: "total of Page", place: "src/page.ts:7:3" }]]);
    expect(bars).toHaveLength(1);
    expect(bars[0]).toMatchObject({ name: "Page", why: "total of Page changed", inside: [{ name: "Badge", why: "value changed" }] });
    expect([...barsIn(bars)].map(({ name }) => name)).not.toContain("Column");
    expect(ms).toBe(bars[0].ms);
    expect(ownTime(bars[0])).toBeLessThan(ms);
  });

  it("lets nobody else listen while it runs, so that it measures the app and not the tools", () => {
    const heard = vi.fn();
    const stop = watchRuntime({ started: heard });
    const alone = watchRuntime({ isAlone: true });
    count.value++;
    flushSync();
    expect(heard).not.toHaveBeenCalled();
    alone();
    count.value++;
    flushSync();
    expect(heard).toHaveBeenCalled();
    stop();
  });

  it("comes back from a file as it was, and nothing else does", async () => {
    const recording = await record(1);
    const text = JSON.stringify(recording);
    expect(readRecording(text)).toEqual(recording);
    const without = (change: (copy: any) => void): string => {
      const copy = JSON.parse(text);
      change(copy);
      return JSON.stringify(copy);
    };
    const wrong = ["", "[]", "null", '{"format":"x"}', without((all) => { all.version = 2; }), without((all) => { all.madeAt = "yesterday"; }), without((all) => { all.updates[0].event = 7; }),
      without((all) => { all.updates[0].bars[0].ms = -1; }), without((all) => { all.updates[0].bars[0].name = { toString: 1 }; }), without((all) => { all.updates[0].bars[0].inside = [null]; }), without((all) => { delete all.events; })];
    for (const each of wrong) expect(readRecording(each), each.slice(0, 80)).toBeNull();
  });

  it("can be compared with another one, by name", async () => {
    const [before, after] = [await record(3), await record(1)];
    const rows = compareRecordings(before, after);
    expect(rows.find(({ name }) => name === "Badge")!.runs).toEqual([3, 1]);
    expect(rows.every(({ ms: [a, b] }, i) => i === 0 || Math.abs(a - b) <= Math.abs(rows[i - 1].ms[0] - rows[i - 1].ms[1]))).toBe(true);
  });
});
