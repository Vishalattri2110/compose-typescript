import { button, el, refill } from "../panel/elements.ts";
import { valueLines } from "../panel/value-view.ts";
import { coverBody, coverUrl } from "./cover.ts";
import type { KeptNote, RealtimeLog } from "./realtime-log.ts";

const WAYS: Record<KeptNote["kind"], string> = { opened: "Opened", closed: "Closed", in: "Received", out: "Sent", dropped: "Not sent" };
const MAX_ROWS = 100;
const time = (at: number): string => {
  const date = new Date(at);
  return `${[date.getHours(), date.getMinutes(), date.getSeconds()].map((part) => String(part).padStart(2, "0")).join(":")}.${String(date.getMilliseconds()).padStart(3, "0")}`;
};

/** Messages of createRealtimeClient() and createEventStream(), the newest first. */
export const createRealtimeView = (log: RealtimeLog) => {
  let text = "";
  const open = new Set<string>();
  const list = el("ol", { class: "log" });
  const empty = el("p", { class: "empty" });
  const line = ({ id, kind, at, url, text: message }: KeptNote): HTMLElement => {
    const value = message === undefined ? undefined : coverBody(message);
    const type = typeof value === "object" && value !== null && "type" in value ? String(value.type) : "message";
    return el("li", { class: "entry" },
      el("div", { class: "head" }, el("span", { class: `way ${kind}` }, WAYS[kind]), el("time", {}, time(at)), value === undefined && el("span", { class: "selectable" }, coverUrl(url))),
      value !== undefined && valueLines([{ id: String(id), name: type, value, note: kind === "dropped" ? "there was no connection" : null }], { open, onToggle: () => update() }));
  };
  let drawn = "";
  const update = (): void => {
    const shown = log.all.filter((note) => `${WAYS[note.kind]} ${note.text ?? note.url}`.toLowerCase().includes(text)).slice(-MAX_ROWS).reverse();
    const next = JSON.stringify([shown.map(({ id }) => id), [...open], log.all.length > 0]);
    if (next === drawn) return;
    drawn = next;
    empty.hidden = shown.length > 0;
    empty.textContent = log.all.length ? "No message fits this filter." : "Nothing yet. Messages of createRealtimeClient() and createEventStream() show up here.";
    refill(list, ...shown.map(line));
  };
  const search = el("input", { type: "search", placeholder: "Filter", "aria-label": "Filter the messages", spellcheck: "false", on: { input: () => { text = search.value.trim().toLowerCase(); update(); } } });
  return { element: el("div", { class: "view" }, el("div", { class: "bar" }, search, button("Clear", () => { log.clear(); update(); })), el("div", { class: "scroll" }, empty, list)), update };
};
