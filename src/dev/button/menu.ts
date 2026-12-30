/** What the button shows when it is pressed. Loaded then, and not with the page. */
import { openInEditor } from "../error-details.ts";
import type { Finding, FindingStore } from "../findings/finding-store.ts";
import { button, el, refill } from "../panel/elements.ts";
import { SHORTCUT_NAME } from "../panel/shortcut.ts";
import { readPageFacts } from "./page-facts.ts";

export interface MenuOptions {
  findings: FindingStore;
  root: HTMLElement;
  isPanelOpen(): boolean;
  onPanel(): void;
  /** There are more findings than fit. */
  onMore(): void;
  onMove(): void;
  onHide(): void;
  /** `isKeyboard`: the focus was in the menu and has to go back to the button. */
  onClose(options: { isKeyboard: boolean }): void;
}
export interface Menu {
  close(): void;
}

const MAX_SHOWN = 6;
const REFRESH_MS = 500;
const KINDS = { error: "Error", loop: "Loop", memory: "Memory", waste: "Waste", access: "Accessibility" } as const;
const number = new Intl.NumberFormat("en");
const amount = (value: number, one: string): string => `${number.format(value)} ${one}${value === 1 ? "" : "s"}`;

const findingLine = ({ id, kind, words, advice, place }: Finding): HTMLElement => {
  const content = [el("span", { class: "words" }, words), place && el("span", { class: "line" }, place.name.replace(/:\d+$/, ""))];
  const title = [words, advice].filter(Boolean).join("\n");
  if (!place) return el("div", { class: `finding ${kind}`, title }, ...content);
  return button(words, () => openInEditor({ ...place, code: [], caret: 0 }), {
    class: `finding ${kind}`, title, "data-id": id, "aria-label": `${KINDS[kind]}: ${words} Open ${place.name.replace(/:\d+$/, "")} in the editor`,
  }, ...content);
};

export const openMenu = ({ findings, root, isPanelOpen, onPanel, onMore, onMove, onHide, onClose }: MenuOptions, { takeFocus }: { takeFocus: boolean }): Menu => {
  const found = el("section", { class: "part", "aria-label": "Findings" });
  const facts = el("section", { class: "part", "aria-label": "This page" });
  const act = (work: () => void) => () => {
    close();
    work();
  };
  const actions = el("section", { class: "part", "aria-label": "Actions" },
    button("", act(onPanel), { class: "action" }, isPanelOpen() ? "Close the panel" : "Open the panel", el("kbd", {}, SHORTCUT_NAME)),
    button("Move to the next corner", onMove, { class: "action" }),
    button("Hide until the next start", act(onHide), { class: "action", title: "Until the dev server is started again. Errors still show the button." }));
  const menu = el("div", { class: "menu", role: "dialog", "aria-label": "Developer tools", tabindex: -1 }, found, facts, actions);

  const drawFindings = (): void => {
    const { all } = findings;
    refill(found,
      el("h2", {}, all.length ? amount(all.length, "finding") : "Findings"),
      all.length ? el("ul", {}, ...all.slice(0, MAX_SHOWN).map((finding) => el("li", {}, findingLine(finding)))) : el("p", { class: "nothing" }, "Nothing so far."),
      all.length > MAX_SHOWN && button(`${all.length - MAX_SHOWN} more in the panel`, act(onMore), { class: "action", "data-id": "more" }));
  };
  const drawFacts = (): void => {
    // Whoever selects a text here wants to copy it.
    if (facts.contains((root.getRootNode() as Document).getSelection?.()?.anchorNode ?? null)) return;
    const { route, composables, runs, skips } = readPageFacts();
    facts.replaceChildren(el("dl", {},
      ...(route ? [el("dt", {}, "Route"), el("dd", {}, route.pattern), el("dt", {}, "Rendered"), el("dd", {}, route.rendered, el("div", { class: "why" }, `because ${route.why}`))] : []),
      el("dt", {}, "Runs"), el("dd", {}, `${number.format(runs)}, and ${number.format(skips)} skipped`, el("div", { class: "why" }, `${amount(composables, "composable")} on the page now`))));
  };

  /** Also when the Tab key has gone past the last button, where nothing on the page has the focus. */
  const hasFocus = (): boolean => (root.getRootNode() as ShadowRoot).activeElement !== null || (takeFocus && document.activeElement === document.body);
  const close = (isKeyboard = hasFocus()): void => {
    if (!menu.isConnected) return;
    clearInterval(timer);
    stop();
    removeEventListener("pointerdown", onOutside, { capture: true });
    removeEventListener("keydown", onKey, { capture: true });
    menu.remove();
    onClose({ isKeyboard });
  };
  const { host } = root.getRootNode() as ShadowRoot;
  const onOutside = (event: Event): void => {
    if (!event.composedPath().includes(host)) close(false);
  };
  /** Before the page, also while the focus is still there: Escape would close a dialog of the page along with the menu. */
  const onKey = (event: KeyboardEvent): void => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopImmediatePropagation();
    close();
  };
  // A click leaves the focus on the page. Facts can still be selected.
  menu.addEventListener("mousedown", (event) => {
    if (!(event.target as Element).closest("dd")) event.preventDefault();
  });
  menu.addEventListener("focusout", (event) => {
    // The Tab key has left the menu for the page. Without a next element it is another window, or the menu was drawn again.
    if (event.relatedTarget && !root.contains(event.relatedTarget as Node)) close(false);
  });

  addEventListener("pointerdown", onOutside, { capture: true });
  addEventListener("keydown", onKey, { capture: true });
  const stop = findings.onChange(drawFindings);
  const timer = setInterval(drawFacts, REFRESH_MS);
  drawFindings();
  drawFacts();
  root.append(menu);
  if (takeFocus) menu.focus({ preventScroll: true });
  return { close: () => close() };
};
