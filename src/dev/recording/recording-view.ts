import type { StartedWorkWatch } from "../findings/started-work.ts";
import { button, el, icon, refill } from "../panel/elements.ts";
import { readSaved, save } from "../panel/saved.ts";
import { showInPerformancePanel } from "./performance-marks.ts";
import { createRecorder } from "./recorder.ts";
import { RECORDING_CSS } from "./recording-css.ts";
import { MAX_BARS, barsIn, compareRecordings, readRecording, type Bar, type Recording, type Update } from "./recording.ts";

const MAX_UPDATES = 100;
const MAX_LINES = 150;
/** Of the whole update. What is shorter only gets counted. */
const LEAST_SHARE = 0.002;
/** Larger files cannot be one of ours. */
const MAX_FILE = 50_000_000;

const number = new Intl.NumberFormat("en", { maximumFractionDigits: 0 });
const amount = (value: number, one: string): string => `${number.format(value)} ${one}${value === 1 ? "" : "s"}`;
const time = (ms: number): string => (ms >= 1000 ? `${(ms / 1000).toFixed(2)} s` : ms >= 100 ? `${ms.toFixed(0)} ms` : ms >= 0.05 || !ms ? `${ms.toFixed(1)} ms` : "< 0.1 ms");
const sum = (all: readonly { ms: number }[]): number => all.reduce((total, { ms }) => total + ms, 0);
const countBars = ({ updates }: Recording): number => updates.reduce((total, { bars }) => total + [...barsIn(bars)].length, 0);

interface Named {
  name: string;
  recording: Recording;
}

export interface RecordingViewOptions {
  origin: StartedWorkWatch["origin"];
}

/** Start, use the page, stop, and see what ran: per click, in order, and what was inside of what. */
export const createRecordingView = ({ origin }: RecordingViewOptions) => {
  const all: Named[] = [];
  let shown: Named | null = null;
  let compared: Named | null = null;
  let opened = new Set<string>();
  let isAsking = false;

  const message = el("p", { class: "empty", role: "status" });
  const say = (text: string): void => {
    message.textContent = text;
    message.hidden = !text;
  };
  const recorder = createRecorder({ origin, onFull: () => setTimeout(() => void toggle()) });

  const add = (named: Named): void => {
    all.push(named);
    // The one before is what it is compared with most of the time, but only when somebody asks for that.
    [shown, compared] = [named, null];
    opened = new Set();
    draw();
  };
  const toggle = async (): Promise<void> => {
    if (isAsking) return;
    if (!recorder.isRunning && !startButton.hasAttribute("data-is-on")) {
      recorder.start();
      startButton.setAttribute("data-is-on", "");
      startButton.textContent = "Stop";
      say("Recording. Use the page, then press Stop. The other tabs count nothing in the meantime.");
      result.replaceChildren();
      return;
    }
    isAsking = true;
    const recording = await recorder.stop();
    isAsking = false;
    startButton.removeAttribute("data-is-on");
    startButton.textContent = "Record";
    if (!recording.updates.length) {
      say("Nothing ran in that time.");
      return draw();
    }
    say(recording.isCut ? `The recording ended by itself after ${number.format(MAX_BARS)} runs.` : "");
    add({ name: `${all.length + 1}: ${recording.page}, ${new Date(recording.madeAt).toLocaleTimeString("en", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}`, recording });
  };

  const saveFile = (): void => {
    if (!shown) return;
    const { recording } = shown;
    const address = URL.createObjectURL(new Blob([JSON.stringify(recording)], { type: "application/json" }));
    const link = el("a", { href: address });
    link.download = `recording${recording.page.replace(/[^\w-]+/g, "-").replace(/-$/, "")}-${recording.madeAt.slice(0, 19).replace(/\D/g, "")}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(address), 10_000);
  };
  const file = el("input", { type: "file", hidden: true, "aria-label": "File with a recording", on: { change: () => void openFile() } });
  file.accept = ".json,application/json";
  const openFile = async (): Promise<void> => {
    const [chosen] = file.files ?? [];
    if (!chosen) return;
    const recording = chosen.size <= MAX_FILE ? readRecording(await chosen.text()) : null;
    file.value = ""; // or the same file could not be chosen again
    if (!recording) return say(`${chosen.name} is no recording of this panel.`);
    say("");
    add({ name: `${all.length + 1}: ${chosen.name}`, recording });
  };

  const startButton = button("Record", () => void toggle());
  const saveButton = button("Save", saveFile, { title: "Save what is shown as a file" });
  const openButton = button("Open", () => file.click(), { title: "Open a file with a recording" });
  const which = el("select", { "aria-label": "Which recording", on: { change: () => { [shown, compared] = [all[Number(which.value)], null]; opened = new Set(); draw(); } } });
  const other = el("select", { "aria-label": "Compare with an earlier one", on: { change: () => { compared = all[Number(other.value)] ?? null; draw(); } } });
  const marks = el("input", { type: "checkbox", on: { change: () => {
    save({ isMarking: marks.checked });
    showInPerformancePanel(marks.checked);
  } } });
  marks.checked = readSaved().isMarking;

  const fold = (id: string, label: string, times: string, content: () => HTMLElement, more: { class: string }): HTMLElement => {
    const isOpen = opened.has(id);
    return el("li", more,
      button(label, () => {
        if (isOpen) opened.delete(id);
        else opened.add(id);
        draw();
      }, { class: "fold", "aria-expanded": isOpen, "data-id": `fold:${id}` }, icon("arrow"), el("span", { class: "what" }, label), el("span", { class: "time" }, times)),
      isOpen && content());
  };

  const barLines = ({ at, ms, bars }: Update): HTMLElement => {
    const lines: HTMLElement[] = [];
    let isFull = false;
    const [start, whole] = [bars[0]?.at ?? at, Math.max(ms, (bars.at(-1)?.at ?? at) + (bars.at(-1)?.ms ?? 0) - (bars[0]?.at ?? at), 0.001)];
    const visit = (inside: readonly Bar[], depth: number): void => {
      let short: Bar[] = [];
      const tellShort = (): void => {
        if (short.length) lines.push(el("li", {}, el("span", { class: "who muted" }, `${"\u00a0".repeat(depth * 2)}${amount(short.length, "shorter one")}`), el("span"), el("span", { class: "time" }, time(sum(short)))));
        short = [];
      };
      for (const bar of inside) {
        if (isFull) return;
        if (inside.length > 8 && bar.ms < whole * LEAST_SHARE) {
          short.push(bar);
          continue;
        }
        tellShort();
        if (lines.length >= MAX_LINES) {
          isFull = true;
          return;
        }
        const piece = el("i");
        piece.style.left = `${Math.max(0, Math.min(99, ((bar.at - start) / whole) * 100))}%`;
        piece.style.width = `${Math.min(100, (bar.ms / whole) * 100)}%`;
        lines.push(el("li", { title: `${bar.name}: ${bar.why}` },
          el("span", { class: "who" }, `${"\u00a0".repeat(Math.min(depth, 12) * 2)}${bar.name} `, el("small", {}, bar.why)), el("span", { class: "track", "aria-hidden": true }, piece), el("span", { class: "time" }, time(bar.ms))));
        visit(bar.inside, depth + 1);
      }
      tellShort();
    };
    visit(bars, 0);
    return el("div", {}, el("ul", { class: "bars" }, ...lines), isFull && el("p", { class: "muted" }, `Only the first ${MAX_LINES} are shown. The file has all of them.`));
  };
  const updateLine = (update: Update, index: number): HTMLElement => {
    const { changes, bars, at, ms } = update;
    const names = [...new Set(changes.map(({ state, place }) => `${state}${place ? ` in ${place.replace(/:\d+$/, "")}` : ""}`))];
    const label = names.length ? `${names.slice(0, 3).join(", ")}${names.length > 3 ? ` and ${names.length - 3} more` : ""} changed` : bars[0]?.why === "came onto the page" ? `${bars[0].name} came onto the page` : "Something asked for it";
    return fold(`update:${index}`, label, `${time(at)} · ${amount([...barsIn(bars)].length, "run")} · ${time(ms)}`, () => barLines(update), { class: "update" });
  };
  /** Updates that belong to the same click follow each other below it. */
  const eventLines = ({ events, updates }: Recording): HTMLElement[] => {
    const groups: { event: number | null; all: { update: Update; index: number }[] }[] = [];
    updates.forEach((update, index) => {
      const last = groups.findLast(({ event }) => event === update.event);
      // Without a click, only what follows directly belongs together.
      const isSame = last && (update.event !== null || last === groups.at(-1));
      if (isSame) last.all.push({ update, index });
      else groups.push({ event: update.event, all: [{ update, index }] });
    });
    return groups.map(({ event, all: inside }, i) => {
      const { name, at } = event === null ? { name: "By itself: a timer, a request, or the start of a page", at: inside[0].update.at } : events[event];
      return fold(`event:${i}`, name[0].toUpperCase() + name.slice(1), `${time(at)} · ${amount(inside.length, "update")} · ${time(sum(inside.map(({ update }) => update)))}`,
        () => el("ul", {}, ...inside.slice(0, MAX_UPDATES).map(({ update, index }) => updateLine(update, index)), inside.length > MAX_UPDATES && el("li", { class: "muted" }, `And ${amount(inside.length - MAX_UPDATES, "more update")}.`)), { class: "event-line" });
    });
  };

  const strip = ({ ms, events, updates }: Recording): HTMLElement => {
    const highest = Math.max(1, ...updates.map((update) => update.ms));
    const at = (piece: HTMLElement, left: number): HTMLElement => {
      piece.style.left = `${Math.min(99.5, (left / Math.max(1, ms)) * 100)}%`;
      return piece;
    };
    return el("div", { class: "strip", "aria-hidden": true },
      ...events.map((event) => at(el("i", { class: "event" }), event.at)),
      ...updates.slice(0, 2000).map((update) => {
        const piece = at(el("i"), update.at);
        piece.style.width = `${(update.ms / Math.max(1, ms)) * 100}%`;
        piece.style.height = `${Math.max(5, (update.ms / highest) * 100)}%`;
        return piece;
      }));
  };

  const comparison = (before: Recording, after: Recording): HTMLElement => {
    const cell = ([a, b]: [number, number], text: (value: number) => string): HTMLElement =>
      el("td", { class: "number" }, `${text(a)} → `, el("span", { class: b < a ? "less" : b > a ? "more" : undefined }, text(b)));
    const rows = compareRecordings(before, after);
    return el("table", { class: "runs" },
      el("thead", {}, el("tr", {}, el("th", { scope: "col" }, "Composable"), el("th", { scope: "col", class: "number" }, "Runs"), el("th", { scope: "col", class: "number" }, "On its own"))),
      el("tbody", {},
        el("tr", {}, el("th", { scope: "row" }, el("b", {}, "All")), cell([countBars(before), countBars(after)], number.format), cell([sum(before.updates), sum(after.updates)], time)),
        ...rows.slice(0, MAX_LINES).map(({ name, runs, ms }) => el("tr", {}, el("th", { scope: "row" }, name), cell(runs, number.format), cell(ms, time)))));
  };

  const result = el("div");
  const chooser = el("div", { class: "bar" }, which, other);
  const draw = (): void => {
    saveButton.disabled = !shown;
    chooser.hidden = !all.length;
    if (!shown) {
      if (!message.textContent) say("Press Record, do one thing on the page, and press Stop. Then you see what ran because of it, how long it took, and what started it.");
      return result.replaceChildren();
    }
    const now = shown;
    which.replaceChildren(...all.map(({ name }, i) => el("option", { value: String(i) }, name)));
    which.value = String(all.indexOf(now));
    other.replaceChildren(el("option", { value: "" }, "Compare with…"), ...all.flatMap((each, i) => (each === now ? [] : [el("option", { value: String(i) }, each.name)])));
    other.value = compared ? String(all.indexOf(compared)) : "";
    other.hidden = all.length < 2;
    const { recording } = now;
    refill(result,
      el("p", { class: "summary" }, `${amount(recording.updates.length, "update")} with ${amount(countBars(recording), "run")} took ${time(sum(recording.updates))} of ${time(recording.ms)}.`),
      ...(compared ? [el("h3", {}, `${compared.name} → ${now.name}`), comparison(compared.recording, recording)] : [strip(recording), el("ul", {}, ...eventLines(recording))]));
  };

  const element = el("div", { class: "view" }, el("style", {}, RECORDING_CSS),
    el("div", { class: "bar" }, startButton, saveButton, openButton, file, el("span", { class: "space" }), el("label", { class: "check", title: "Chrome shows them in a track of their own" }, marks, "Names in the Performance panel of the browser")),
    chooser,
    el("div", { class: "scroll recording" }, message, result));
  draw();
  // What is shown only changes when somebody presses something.
  return { element, update() {} };
};
