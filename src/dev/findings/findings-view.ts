import type { Group } from "../../runtime/composer.ts";
import { isAlive } from "../panel/composables.ts";
import { button, el, refill } from "../panel/elements.ts";
import { placeLink } from "../panel/place-link.ts";
import { pointsTo, watchPointer } from "../panel/pointed-groups.ts";
import type { Finding, FindingStore } from "./finding-store.ts";
import { FINDINGS_CSS } from "./findings-css.ts";

const TITLES: Record<Finding["kind"], string> = {
  error: "Errors", loop: "Starts itself again", memory: "Stays in memory", waste: "Work and traffic for nothing", access: "Not everybody can use this",
};

export interface FindingsViewOptions {
  findings: FindingStore;
  /** Shows a composable in the tree. */
  onChoose(g: Group): void;
  onHover(g: Group | null): void;
}

/** Everything that was found on this page, the most expensive first. The button shows the same. */
export const createFindingsView = ({ findings, onChoose, onHover }: FindingsViewOptions) => {
  const status = el("span", { role: "status" });
  const body = el("div", { class: "scroll found", tabindex: 0, role: "group", "aria-label": "Findings" });
  watchPointer(body, onHover);

  const groupOf = ({ group }: Finding): Group | undefined => {
    const g = group?.deref();
    return g && isAlive(g) ? g : undefined;
  };
  const line = (finding: Finding): HTMLElement => {
    const { id, words, advice, place, price } = finding;
    return pointsTo(el("li", {},
      el("p", { class: "words" }, words),
      advice && el("p", { class: "what-to-do" }, advice),
      el("div", { class: "foot" },
        groupOf(finding) && button("Show in the tree", () => {
          const g = groupOf(finding);
          if (g) onChoose(g);
        }, { "data-id": `tree:${id}` }),
        placeLink(place, { id: `place:${id}` }),
        price && el("span", { class: "price" }, price))), () => groupOf(finding));
  };

  let drawn: readonly Finding[] | null = null;
  const update = (): void => {
    const { all } = findings;
    // Drawn again only when something is new, so that a text can be selected and copied.
    if (all === drawn) return;
    drawn = all;
    const text = all.length ? `${all.length} ${all.length === 1 ? "finding" : "findings"} on this page` : "Nothing found so far";
    if (status.textContent !== text) status.textContent = text;
    const kinds = [...new Set(all.map(({ kind }) => kind))];
    const { scrollTop } = body;
    refill(body,
      !all.length && el("p", { class: "empty" }, "Use the page, and go to other pages and back. What fails, runs too often, stays in memory, or is hard to use shows up here."),
      ...kinds.map((kind) => el("section", {}, el("h3", {}, TITLES[kind]), el("ul", {}, ...all.filter((finding) => finding.kind === kind).map(line)))),
      all.length > 0 && el("p", { class: "muted" }, "An edit clears the list, and what is still wrong comes back. A tool does not find everything: try the page with the keyboard and with a screen reader too."));
    body.scrollTop = scrollTop;
  };
  const element = el("div", { class: "view" }, el("style", {}, FINDINGS_CSS), el("div", { class: "bar" }, status), body);
  return { element, update };
};
