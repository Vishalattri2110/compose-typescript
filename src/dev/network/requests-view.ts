import { button, el, icon, refill } from "../panel/elements.ts";
import type { SourcePlaces } from "../panel/source-places.ts";
import type { ClientCall, SentRequest } from "./client-calls.ts";
import { coverText, coverUrl } from "./cover.ts";
import { chainOf, fetchLine, msWords, problemOf, statusWord } from "./request-parts.ts";
import type { ServerRequest } from "./server-requests.ts";
import type { NetworkNotes } from "./watch-network.ts";

type Side = "all" | "browser" | "server";
type Shown = { at: number; id: string; side: Side; text: string; call: ClientCall; request?: undefined } | { at: number; id: string; side: Side; text: string; request: ServerRequest; call?: undefined };

const MAX_ROWS = 100;
const KINDS: Record<ServerRequest["kind"], string> = { load: "load()", page: "page", action: "action", api: "API route" };
const SOURCES: Record<ClientCall["source"], string | null> = { network: null, cache: "from the cache", old: "old answer from the cache", shared: "shared" };
const SOURCE_WORDS: Record<ClientCall["source"], string> = {
  network: "It went out.", cache: "From the cache. Nothing went out.", old: "From the cache at once, and a new answer was fetched behind it.", shared: "It joined the same request, which was already on its way.",
};
const plural = (count: number, one: string): string => `${count} ${one}${count === 1 ? "" : "s"}`;
const sign = (text: string | null | undefined | false, isWarning = false): HTMLElement | null => (text ? el("span", { class: `sign${isWarning ? " warn" : ""}` }, text) : null);

/** Requests of the browser and of the server in one list, the newest first. */
export const createRequestsView = ({ calls, server }: NetworkNotes, places: SourcePlaces) => {
  let side: Side = "all";
  let text = "";
  const open = new Set<string>();
  const values = { open: new Set<string>(), onToggle: () => update() };
  const body = el("tbody");
  const table = el("table", { class: "runs" }, el("thead", {}, el("tr", {}, el("th", { scope: "col" }, "Request, newest first"), el("th", { scope: "col", class: "status" }, "Status"), el("th", { scope: "col", class: "number" }, "ms"))), body);
  const empty = el("p", { class: "empty" });

  const shown = (): Shown[] => {
    const all: Shown[] = [
      ...calls.all.map((call): Shown => ({ at: call.at, id: `b${call.id}`, side: "browser", text: `${call.method} ${call.url} ${call.viewModel ?? ""}`, call })),
      ...server.all.map((request): Shown => ({ at: request.at, id: `s${request.id}`, side: "server", text: `${request.method} ${request.path} ${request.file ?? ""} ${KINDS[request.kind]}`, request })),
    ];
    return all.filter((one) => (side === "all" || one.side === side) && one.text.toLowerCase().includes(text)).sort((a, b) => b.at - a.at).slice(0, MAX_ROWS);
  };

  const sentLine = (sent: SentRequest, call: ClientCall): HTMLElement => {
    const isRepeated = call.sent.some((other) => other !== sent && other.attempt === sent.attempt && other.from < sent.from);
    return el("li", {}, `${isRepeated ? "Sent again by an interceptor" : `Try ${sent.attempt}`}: `, statusWord(sent.status, sent.error, sent.ms === null), el("span", { class: "muted" }, ` ${msWords(sent.ms)} ms`),
      sent.error && el("p", { class: "problem" }, coverText(sent.error)),
      sent.changes.length > 0 && el("ul", {}, ...sent.changes.map((change) => el("li", { class: "selectable" }, change))));
  };
  const callDetails = (call: ClientCall, id: string): (HTMLElement | null)[] => {
    const chain = places.chain(call.stack());
    return [
      el("h4", {}, "Who asked"),
      call.viewModel ? el("p", {}, call.viewModel) : null,
      chainOf(chain, `${id}:chain`) ?? el("p", { class: "muted" }, chain === undefined ? "Looking for the line…" : "No line of the app is in the stack."),
      el("h4", {}, "What happened"),
      el("p", {}, call.pretended ? `Pretended: ${call.pretended}. The cache is left out while something is pretended.` : call.outcome === "running" && !call.sent.length ? "It has not gone out yet." : SOURCE_WORDS[call.source]),
      call.sent.length ? el("ul", { class: "steps" }, ...call.sent.map((sent) => sentLine(sent, call))) : null,
      call.isAnswerChanged ? el("p", {}, "An interceptor gave back another answer than the one that came.") : null,
      call.error ? el("p", { class: "problem" }, `${call.outcome === "cancelled" ? "Cancelled: " : ""}${coverText(call.error)}`) : null,
    ];
  };
  const requestDetails = (request: ServerRequest, id: string): (HTMLElement | null)[] => [
    el("h4", {}, "On the server"),
    request.pretended ? el("p", {}, `Pretended: ${request.pretended}.`) : null,
    request.file && !request.parts.length ? el("p", {}, request.file) : null,
    request.parts.length ? el("ul", { class: "steps" }, ...request.parts.map((part, i) => el("li", {}, `${part.name}${part.file ? ` of ${part.file}` : ""}: `, el("span", { class: "muted" }, `${msWords(part.ms)} ms`),
      part.leaves && el("p", { class: "muted" }, part.leaves), part.error && problemOf(part.error, `${id}:part${i}`)))) : null,
    request.error && !request.parts.some(({ error }) => error?.message === request.error!.message) ? problemOf(request.error, `${id}:error`) : null,
    el("h4", {}, request.fetches.length ? `Asked with fetch(): ${request.fetches.length}` : "Asked nothing with fetch()"),
    request.fetches.length ? el("ul", { class: "steps" }, ...request.fetches.map((each, i) => fetchLine(each, `${id}:fetch${i}`, values))) : null,
  ];

  const rowOf = (one: Shown): HTMLElement[] => {
    const { id, call, request } = one;
    const isOpen = open.has(id);
    const name = call ? `${call.method} ${coverUrl(call.url.replace(location.origin, ""))}` : `${request.method} ${request.path}`;
    const toggle = button(name, () => {
      if (isOpen) open.delete(id);
      else open.add(id);
      update();
    }, { class: "open", "data-id": `request:${id}`, "aria-expanded": isOpen }, icon("arrow"), name);
    const signs = call
      ? [el("span", { class: "muted" }, call.viewModel ? `by ${call.viewModel}` : "in the browser"), sign(SOURCES[call.source]), sign(call.attempts > 1 && plural(call.attempts, "try").replace("trys", "tries"), true), sign(call.outcome === "cancelled" && "cancelled"), sign(call.pretended && "pretended", true)]
      : [el("span", { class: "muted" }, `${KINDS[request.kind]}, on the server`), sign(request.fetches.length > 0 && `fetch ${request.fetches.length} ×`), sign(request.pretended && "pretended", true)];
    const last = call?.sent.at(-1);
    const status = call
      ? (call.outcome === "running" ? statusWord(null, null, true) : statusWord(last?.status ?? null, call.outcome === "failed" ? call.error : null))
      : statusWord(request.status, request.error?.message ?? null, request.ms === null);
    const row = el("tr", {}, el("th", { scope: "row" }, el("span", { class: "who" }, toggle, ...signs)), el("td", { class: "status" }, status), el("td", { class: "number" }, msWords(call ? call.ms : request.ms)));
    if (!isOpen) return [row];
    return [row, el("tr", { class: "why" }, el("td", { colspan: 3 }, ...(call ? callDetails(call, id) : requestDetails(request, id))))];
  };

  /** Everything that a row can show differently. */
  const stateOf = ({ id, call, request }: Shown): unknown =>
    (call ? [id, call.ms, call.viewModel, call.source, call.sent.map(({ ms }) => ms), open.has(id) && places.chain(call.stack())] : [id, request.version]);
  let drawn = "";
  const update = (): void => {
    const rows = shown();
    const next = JSON.stringify([rows.map(stateOf), [...open], [...values.open], calls.all.length + server.all.length > 0]);
    // The panel asks often. A new row under the pointer would lose the click, and a selected text its selection.
    if (next === drawn) return;
    drawn = next;
    empty.hidden = rows.length > 0;
    empty.textContent = calls.all.length || server.all.length ? "No request fits these filters."
      : "Nothing yet. Requests of createHttpClient() show up here, and on the server load(), actions, and src/api with everything that they fetch.";
    table.hidden = !rows.length;
    refill(body, ...rows.flatMap(rowOf));
  };
  const search = el("input", { type: "search", placeholder: "Filter", "aria-label": "Filter the requests", spellcheck: "false", on: { input: () => { text = search.value.trim().toLowerCase(); update(); } } });
  const sides = el("select", { "aria-label": "Where", on: { change: () => { side = sides.value as Side; update(); } } }, el("option", { value: "all" }, "Everywhere"), el("option", { value: "browser" }, "In the browser"), el("option", { value: "server" }, "On the server"));
  const element = el("div", { class: "view" }, el("div", { class: "bar" }, search, sides, button("Clear", () => { calls.clear(); server.clear(); update(); })), el("div", { class: "scroll" }, empty, table));
  return { element, update };
};
