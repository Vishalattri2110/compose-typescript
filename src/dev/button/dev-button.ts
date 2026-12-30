import type { Finding, FindingStore } from "../findings/finding-store.ts";
import { el } from "../panel/elements.ts";
import { readSaved, save, type Corner } from "../panel/saved.ts";
import { BUTTON_CSS } from "./button-css.ts";
import { logo } from "./logo.ts";

/** Further than this it is a drag and not a press. */
const DRAG_FROM = 4;
const CORNERS: Corner[] = ["bottom-left", "bottom-right", "top-right", "top-left"];

export interface DevButtonOptions {
  findings: FindingStore;
  /** Differs with every start of the dev server. */
  start: string;
  /** `root` is where the menu goes. */
  onPress(options: { root: HTMLElement; isKeyboard: boolean }): void;
}
export interface DevButton {
  readonly host: HTMLElement;
  setOpen(isOpen: boolean): void;
  /** The page is being compiled, or takes over new code. */
  setWorking(isWorking: boolean): void;
  moveOn(): void;
  hide(): void;
  focus(): void;
}

const count = (number: number, one: string): string => `${number} ${one}${number === 1 ? "" : "s"}`;
/** What the colors and the number say, in words. */
const labelOf = (all: readonly Finding[], isWorking: boolean): string => {
  const errors = all.filter(({ kind }) => kind === "error").length;
  return ["Developer tools", errors && count(errors, "error"), all.length > errors && count(all.length - errors, errors ? "other finding" : "finding"), isWorking && "working"]
    .filter(Boolean).join(", ");
};

/** Round, in a corner of the window, and can be dragged to another one. */
export const createDevButton = ({ findings, start, onPress }: DevButtonOptions): DevButton => {
  const host = document.createElement("compose-typescript-button");
  let { corner, hiddenFor } = readSaved();
  let isWorking = false;

  const number = el("span", { class: "count" });
  const dot = el("span", { class: "dot" });
  const working = el("span", { class: "working" });
  // The last stop of the Tab key, after everything on the page.
  const button = el("button", { type: "button", class: "button", "aria-haspopup": "dialog", "aria-expanded": false }, logo(), number, dot, working);
  const root = el("div", { class: "root" }, button);

  const update = (): void => {
    const errors = findings.all.filter(({ kind }) => kind === "error").length;
    const hasWaste = findings.all.length > errors;
    number.textContent = errors > 99 ? "99+" : String(errors);
    number.hidden = !errors;
    dot.hidden = errors > 0 || !hasWaste;
    working.hidden = !isWorking;
    button.classList.toggle("has-errors", errors > 0);
    button.classList.toggle("has-waste", !errors && hasWaste);
    const label = labelOf(findings.all, isWorking);
    button.setAttribute("aria-label", label);
    button.title = `${label}. Drag to move.`;
    // Whoever hid it still wants to know about errors.
    host.hidden = hiddenFor === start && !errors;
  };
  const place = (): void => { host.dataset.corner = corner; };
  /** Moves from where it is now, unless people asked for less motion. */
  const settle = (next: Corner): void => {
    const before = host.getBoundingClientRect();
    corner = next;
    button.style.transform = "";
    place();
    save({ corner });
    if (typeof host.animate !== "function" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const after = host.getBoundingClientRect();
    host.animate([{ transform: `translate(${before.left + shift.x - after.left}px, ${before.top + shift.y - after.top}px)` }, { transform: "none" }], { duration: 180, easing: "ease-out" });
  };

  let from: { x: number; y: number } | null = null;
  let shift = { x: 0, y: 0 };
  let isDragging = false;
  // The focus stays where it is on the page.
  button.addEventListener("mousedown", (event) => event.preventDefault());
  button.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    from = { x: event.clientX, y: event.clientY };
    shift = { x: 0, y: 0 };
    isDragging = false;
    button.setPointerCapture?.(event.pointerId);
  });
  button.addEventListener("pointermove", (event) => {
    if (!from) return;
    shift = { x: event.clientX - from.x, y: event.clientY - from.y };
    isDragging ||= Math.hypot(shift.x, shift.y) > DRAG_FROM;
    button.classList.toggle("dragged", isDragging);
    if (isDragging) button.style.transform = `translate(${shift.x}px, ${shift.y}px)`;
  });
  const drop = (event: PointerEvent): void => {
    if (from && isDragging) settle(`${event.clientY < innerHeight / 2 ? "top" : "bottom"}-${event.clientX < innerWidth / 2 ? "left" : "right"}`);
    button.classList.remove("dragged");
    from = null;
  };
  button.addEventListener("pointerup", drop);
  button.addEventListener("pointercancel", drop);
  button.addEventListener("click", (event) => {
    // A key makes a click without a pointer.
    if (!isDragging || event.detail === 0) onPress({ root, isKeyboard: event.detail === 0 });
    isDragging = false;
  });

  // What happens here is none of the business of the page.
  for (const type of ["pointerdown", "pointerup", "pointermove", "mousedown", "mouseup", "click", "touchstart", "touchend", "wheel", "keydown", "keyup", "keypress", "focusin", "focusout"]) {
    host.addEventListener(type, (event) => event.stopPropagation(), { passive: true });
  }
  const followTheme = (): void => {
    const { theme } = document.documentElement.dataset;
    if (theme) host.dataset.theme = theme;
    else delete host.dataset.theme;
  };
  new MutationObserver(followTheme).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

  // Closed, so that nothing on the page and no test finds the button. The panel gives the focus back to the host.
  host.attachShadow({ mode: "closed", delegatesFocus: true }).append(el("style", {}, BUTTON_CSS), root);
  followTheme();
  place();
  update();
  findings.onChange(update);
  document.documentElement.append(host);
  return {
    host,
    setOpen: (isOpen) => button.setAttribute("aria-expanded", String(isOpen)),
    setWorking(next) {
      if (next === isWorking) return;
      isWorking = next;
      update();
    },
    moveOn() {
      shift = { x: 0, y: 0 };
      settle(CORNERS[(CORNERS.indexOf(corner) + 1) % CORNERS.length]);
    },
    hide() {
      hiddenFor = start;
      save({ hiddenFor });
      update();
    },
    focus: () => button.focus({ preventScroll: true }),
  };
};
