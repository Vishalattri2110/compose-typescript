import { el } from "../panel/elements.ts";
import { placeLink } from "../panel/place-link.ts";
import type { Place } from "../panel/source-places.ts";
import { valueLines, type ValueViewOptions } from "../panel/value-view.ts";
import { sizeWords } from "./loaded-data.ts";
import type { ServerFetch, ServerProblem } from "./server-requests.ts";

export const msWords = (ms: number | null): string => (ms === null ? "…" : ms >= 100 ? ms.toFixed(0) : ms >= 0.05 || ms === 0 ? ms.toFixed(1) : "< 0.1");
export const statusWord = (status: number | null, error: string | null, isRunning = false): HTMLElement =>
  el("span", { class: error || (status ?? 0) >= 400 ? "bad" : "" }, isRunning ? "waiting" : (status ? String(status) : error ? "failed" : ""));

/** Whoever asked first, and then who asked them. */
export const chainOf = (places: readonly Place[] | null | undefined, id: string): HTMLElement | null =>
  places?.length ? el("span", { class: "chain" }, ...places.map((place, i) => placeLink(place, { id: `${id}:${i}` }))) : null;

export const problemOf = (problem: ServerProblem, id: string): HTMLElement =>
  el("div", {}, el("p", { class: "problem" }, problem.message), placeLink(problem.place, { id, isWhole: true }));

export const fetchLine = ({ method, url, ms, status, error, headers, body, answer, size, places, at }: ServerFetch, id: string, options: ValueViewOptions): HTMLElement =>
  el("li", {}, el("span", { class: "selectable" }, `${method} ${url} `), statusWord(status, error, ms === null), el("span", { class: "muted" }, ` after ${msWords(at)} ms, took ${msWords(ms)} ms${size ? `, ${sizeWords(size)}` : ""}`),
    error && el("p", { class: "problem" }, error), chainOf(places.slice(0, 2), `${id}:place`),
    valueLines([
      { id: `${id}:headers`, name: "headers", value: headers }, ...(body === undefined ? [] : [{ id: `${id}:body`, name: "sent", value: body }]),
      ...(answer === undefined ? [] : [{ id: `${id}:answer`, name: "answer", value: answer }]),
    ], options));
