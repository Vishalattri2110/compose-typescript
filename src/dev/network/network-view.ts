import { button, el } from "../panel/elements.ts";
import type { SourcePlaces } from "../panel/source-places.ts";
import { createApiForm } from "./api-form.ts";
import { createDataView } from "./data-view.ts";
import { NETWORK_CSS } from "./network-css.ts";
import { onPretend } from "./pretend.ts";
import { createPretendBar } from "./pretend-bar.ts";
import { createRealtimeView } from "./realtime-view.ts";
import { createRequestsView } from "./requests-view.ts";
import type { NetworkNotes } from "./watch-network.ts";

/** What the network tab of the browser cannot show: the server, who asked, the data of the page, and pretending. */
export const createNetworkView = (notes: NetworkNotes, places: SourcePlaces, refresh: () => void) => {
  const parts = [
    { name: "Requests", ...createRequestsView(notes, places) },
    { name: "Page data", ...createDataView(notes.data) },
    { name: "Realtime", ...createRealtimeView(notes.realtime) },
    { name: "Try the API", ...createApiForm(notes.server) },
  ];
  let current = parts[0];
  let isAsked = false;
  const pretend = createPretendBar(notes);
  const choices = parts.map((part) => button(part.name, () => {
    current = part;
    update();
  }, { "aria-pressed": false }));

  const update = (): void => {
    if (!isAsked) {
      // From then on the dev server says when there is something new.
      isAsked = true;
      void notes.server.ask();
    }
    parts.forEach((part, i) => {
      part.element.hidden = part !== current;
      choices[i].setAttribute("aria-pressed", String(part === current));
    });
    pretend.update();
    current.update();
  };
  for (const source of [notes.calls, notes.realtime, notes.server]) source.onChange = refresh;
  onPretend(refresh);

  const element = el("div", { class: "view network" }, el("style", {}, NETWORK_CSS), pretend.element,
    el("div", { class: "bar parts", role: "group", "aria-label": "What to show" }, ...choices), ...parts.map((part) => part.element));
  return { element, update };
};
