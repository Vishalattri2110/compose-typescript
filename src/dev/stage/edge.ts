import { el } from "../panel/elements.ts";
import { LIMITS, withinLimits } from "./sizes.ts";

export interface EdgeOptions {
  /** Now, and how much smaller it is drawn. */
  size(): { width: number; zoom: number };
  onWidth(width: number): void;
  /** The next width at which a breakpoint changes. */
  nextStep(width: number, by: 1 | -1): number | undefined;
  onDragging(isDragging: boolean): void;
}
export interface Edge {
  readonly element: HTMLElement;
  update(width: number, name: string): void;
}

/** The right edge of the page, to pull at. */
export const createEdge = ({ size, onWidth, nextStep, onDragging }: EdgeOptions): Edge => {
  const bubble = el("span", { class: "bubble", "aria-hidden": true });
  const element = el("div", {
    class: "edge", role: "separator", tabindex: 0, "aria-orientation": "vertical", "aria-label": "Width of the page", "aria-valuemin": LIMITS.min, "aria-valuemax": LIMITS.max,
    title: "Drag to change the width. With the keyboard: arrow keys, with Shift by 1 px, Page Up and Page Down to the next breakpoint.",
  }, bubble);

  element.addEventListener("pointerdown", (event) => {
    if (event.button) return;
    event.preventDefault();
    element.focus();
    element.setPointerCapture(event.pointerId);
    const { width, zoom } = size();
    onDragging(true);
    element.classList.add("dragged");
    // The page is in the middle, so both sides give way.
    const move = ({ clientX }: PointerEvent): void => onWidth(withinLimits(width + (2 * (clientX - event.clientX)) / zoom));
    element.addEventListener("pointermove", move);
    element.addEventListener("lostpointercapture", () => {
      element.removeEventListener("pointermove", move);
      element.classList.remove("dragged");
      onDragging(false);
    }, { once: true });
  });
  element.addEventListener("keydown", (event) => {
    const { width } = size();
    const by = event.shiftKey ? 1 : 10;
    const keys: Record<string, () => number | undefined> = {
      ArrowRight: () => width + by, ArrowLeft: () => width - by, PageUp: () => nextStep(width, 1), PageDown: () => nextStep(width, -1), Home: () => LIMITS.min,
    };
    const to = keys[event.key]?.();
    if (to === undefined) return;
    event.preventDefault();
    onWidth(withinLimits(to));
  });
  return {
    element,
    update(width, name) {
      const text = name ? `${width} px, ${name}` : `${width} px`;
      bubble.textContent = text;
      element.setAttribute("aria-valuenow", String(width));
      element.setAttribute("aria-valuetext", text);
    },
  };
};
