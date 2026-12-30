import type { Group } from "../../runtime/composer.ts";
import type { Source } from "../../runtime/state.ts";
import { callFile, definitionFile, isComposable, isOwn, nameOf, ownerOf } from "../panel/composables.ts";
import { button, el } from "../panel/elements.ts";
import { placeLink } from "../panel/place-link.ts";
import { pointsTo } from "../panel/pointed-groups.ts";
import type { Place, SourcePlaces } from "../panel/source-places.ts";
import { seeValue } from "../panel/values.ts";
import { readersOf, type Reader, type StateWrites, type Writer } from "./state-users.ts";

export const STATE_USERS_CSS = `
.users { display: grid; gap: 6px; }
.users > section { padding: 8px 10px; border: 1px solid var(--line); border-radius: 6px; min-width: 0; }
.users > .state { border-color: var(--accent); }
.users > .arrow-to { justify-self: center; color: var(--muted); }
.users > .arrow-to::before { content: "↓"; }
.users ul { margin: 0; padding: 0; list-style: none; }
.users ul ul { padding-inline-start: 14px; }
.users li > div { display: flex; align-items: center; flex-wrap: wrap; gap: 0 8px; min-height: 26px; overflow-wrap: anywhere; }
.users .crumb { margin-inline-start: -6px; white-space: normal; text-align: start; }
@container panel (min-width: 720px) {
  .users { grid-template-columns: minmax(0, 1fr) max-content minmax(0, .7fr) max-content minmax(0, 1fr); align-items: center; }
  .users > .arrow-to::before { content: "→"; }
}
`;

export interface StateUsersOptions {
  source: Source;
  name: string;
  /** The state or the list itself, to show what is in it. */
  value: object;
  writes: StateWrites;
  places: SourcePlaces;
  onChoose(g: Group): void;
  onBack(): void;
}

/** State that is read inside of `Column(() => { ... })` belongs to the Column, and that says little without the composable around it. */
const longName = (g: Group, places: SourcePlaces): string => {
  let shown: Group = g;
  while (!isComposable(shown) && shown.parent) shown = shown.parent;
  const owner = ownerOf(shown, places);
  return owner && nameOf(owner) !== nameOf(shown) ? `${nameOf(shown)} in ${nameOf(owner)}` : nameOf(shown);
};

/** The framework calls pages, so for them the line where they are written says more. */
const placeOfReader = (g: Group, places: SourcePlaces): Place | null | undefined => {
  const file = definitionFile(g);
  if (places.file(callFile(g))?.origin !== "app" && file && isOwn(g, places)) return places.definition({ file, name: nameOf(g) });
  return places.call(String(g.key))?.place;
};

/** A small graph of one state: who writes it, what it holds, and who reads it. */
export const stateUsers = ({ source, name, value, writes, places, onChoose, onBack }: StateUsersOptions): HTMLElement[] => {
  // The same line can be reached in several ways, and is one writer all the same.
  const writers = new Map<string, Writer & { place: Place | null }>();
  for (const writer of writes.of(source)) {
    const place = places.stack(writer.stack) ?? null;
    const id = place ? `${writer.by}|${place.name}` : `${writer.by}|${writer.stack}`;
    const known = writers.get(id);
    if (known) known.count += writer.count;
    else writers.set(id, { ...writer, place });
  }
  const times = (count: number, sign: string): HTMLElement | null => (count > 1 ? el("span", { class: "muted" }, `${count} ${sign}`) : null);
  const writerLine = ({ by, place, count }: Writer & { place: Place | null }, i: number): HTMLElement =>
    el("li", {}, el("div", {}, by ?? "Later, after a timer or a request", placeLink(place, { id: `writer:${i}` }), times(count, "times")));
  const readerLine = ({ group, name: reader, count, inside }: Reader, path: string): HTMLElement =>
    el("li", {},
      el("div", {}, group ? pointsTo(button(reader, () => onChoose(group), { class: "crumb", "data-id": `reader:${path}` }), () => group) : reader,
        group && placeLink(placeOfReader(group, places), { id: `read:${path}` }), times(count, "of them")),
      inside.length > 0 && el("ul", {}, ...inside.map((each, i) => readerLine(each, `${path}.${i}`))));
  const readers = readersOf(source, (g) => longName(g, places));
  const seen = seeValue(value);
  return [
    el("div", { class: "actions" }, button("Back", onBack, { "data-id": "users-back" })),
    el("div", { class: "users" },
      el("section", {}, el("h3", {}, "Written by"), writers.size ? el("ul", {}, ...[...writers.values()].map(writerLine)) : el("p", { class: "muted" }, "Nobody since the panel was opened.")),
      el("span", { class: "arrow-to", "aria-hidden": true }),
      el("section", { class: "state" }, el("h2", {}, name), el("p", { class: `value ${seen.kind}` }, seen.text)),
      el("span", { class: "arrow-to", "aria-hidden": true }),
      el("section", {}, el("h3", {}, "Read by"), readers.length ? el("ul", {}, ...readers.map((reader, i) => readerLine(reader, String(i)))) : el("p", { class: "muted" }, "Nobody on the page now."))),
  ];
};
