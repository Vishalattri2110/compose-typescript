import { button, el, refill } from "../panel/elements.ts";
import { sizeWords, type LoadedData, type LoadedPart } from "./loaded-data.ts";

const NAMES = { data: "load()", layout: "loadLayout()" } as const;
const MAX_ROWS = 60;

/** How much every part of the page data takes in the HTML, and what nobody has read. */
export const createDataView = (data: LoadedData) => {
  const content = el("div", { class: "scroll" });
  const rows = (parts: LoadedPart["parts"], isTraced: boolean): HTMLElement[] =>
    parts.slice(0, MAX_ROWS).map(({ path, bytes, isUnread }) => el("tr", {}, el("th", { scope: "row" }, el("code", { class: "name" }, path)), el("td", { class: "number" }, sizeWords(bytes)),
      isTraced && el("td", { class: "status" }, isUnread ? el("span", { class: "sign warn" }, "probably not read") : "read")));
  const section = ({ name, bytes, isTraced, parts }: LoadedPart, file: string | null): HTMLElement =>
    el("section", {}, el("h3", {}, `${NAMES[name]}${file && name === "data" ? ` of ${file}` : ""}: ${sizeWords(bytes)}`),
      parts.length ? el("table", {}, el("thead", {}, el("tr", {}, el("th", { scope: "col" }, "Part"), el("th", { scope: "col", class: "number" }, "In the HTML"), isTraced && el("th", { scope: "col", class: "status" }, "So far"))), el("tbody", {}, ...rows(parts, isTraced)))
        : el("p", { class: "muted" }, "It has no fields."),
      !isTraced && el("p", { class: "muted" }, "Nobody watched when this data came, so it is not known what was read."),
      !isTraced && button("Load the page again to find out", () => location.reload(), { class: "bordered", "data-id": `trace:${name}` }));
  let drawn = "";

  const update = (): void => {
    const now = data.current();
    const next = JSON.stringify([now?.page.route?.file, now?.loaded]);
    if (next === drawn) return;
    drawn = next;
    if (!now?.loaded.length) return refill(content, el("p", { class: "empty" }, "This page has no data from load(). The tab Page shows what it was given."));
    const file = now.page.route?.file.replace(/^\.?\//, "") ?? null;
    refill(content, ...now.loaded.map((part) => section(part, file)),
      el("section", {}, el("p", { class: "muted" }, "All of it is in the HTML of the page, also what nobody needs. Of a list, the first 10 items are watched. What only a click shows counts as not read until somebody clicks, and a part that is copied as a whole counts as read.")));
  };
  return { element: el("div", { class: "view" }, content), update };
};
