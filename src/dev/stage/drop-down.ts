import { button, el } from "../panel/elements.ts";

export interface DropDown {
  readonly element: HTMLElement;
  close(): void;
}
/** A button that shows something below it. Escape and a click elsewhere close it. */
export const dropDown = (label: string, content: HTMLElement, onOpen: () => void): DropDown => {
  const id = `drop-${label.toLowerCase().replaceAll(" ", "-")}`;
  const box = el("div", { class: "drop", id, role: "group", "aria-label": label }, content);
  box.hidden = true;
  const set = (isOpen: boolean): void => {
    box.hidden = !isOpen;
    opener.setAttribute("aria-expanded", String(isOpen));
    if (!isOpen) return;
    onOpen();
    // It ends where the panel starts, and scrolls when that is too little.
    const stage = element.closest<HTMLElement>(".stage");
    if (stage) box.style.maxHeight = `${Math.max(96, stage.getBoundingClientRect().bottom - box.getBoundingClientRect().top - 12)}px`;
  };
  const opener = button(label, () => set(Boolean(box.hidden)), { "aria-expanded": false, "aria-controls": id });
  const element = el("div", { class: "drop-down" }, opener, box);
  element.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || box.hidden) return;
    event.preventDefault();
    event.stopPropagation(); // only this closes, and not the panel
    set(false);
    opener.focus();
  });
  document.addEventListener("pointerdown", (event) => {
    if (!box.hidden && !element.contains(event.target as Node)) set(false);
  }, { capture: true });
  // A click in the page does not reach this document, but takes the focus away from it.
  window.addEventListener("blur", () => {
    if (document.activeElement?.localName === "iframe") set(false);
  });
  return { element, close: () => set(false) };
};
