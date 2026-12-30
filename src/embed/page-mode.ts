import type { ColorMode } from "../style/color-mode.ts";
import { MODE_ATTRIBUTE } from "../style/theme/modes.ts";

/** By the element in the page of somebody else, what stands for the page inside of it. */
const followers = new Map<Element, HTMLElement>();
/** From setColorMode(). */
let chosen: ColorMode = "system";

/** Many pages are only light and say nothing about it, so dark mode needs a page that has it: `color-scheme` in its CSS, on any element around. */
const modeAround = (element: Element): string | null => {
  if (chosen !== "system") return chosen;
  const scheme = getComputedStyle(element).colorScheme ?? "";
  const isDark = scheme.includes("dark");
  return isDark && scheme.includes("light") ? null : isDark ? "dark" : "light";
};

const update = (): void => {
  for (const [element, page] of followers) {
    const mode = modeAround(element);
    if (page.getAttribute(MODE_ATTRIBUTE) === mode) continue;
    if (mode) page.setAttribute(MODE_ATTRIBUTE, mode);
    else page.removeAttribute(MODE_ATTRIBUTE);
  }
};

export const chooseMode = (mode: ColorMode): void => {
  chosen = mode;
  update();
};

let stopWatching = (): void => {};
/** Pages switch with a class or an attribute on <html> or <body>, or with the setting of the device. */
const watch = (): (() => void) => {
  const observer = new MutationObserver(update);
  for (const x of [document.documentElement, document.body]) if (x) observer.observe(x, { attributes: true });
  const controller = new AbortController();
  const { signal } = controller;
  matchMedia("(prefers-color-scheme:dark)").addEventListener("change", update, { signal });
  // Style sheets may arrive after the script.
  addEventListener("load", update, { signal });
  return () => {
    observer.disconnect();
    controller.abort();
  };
};

/** Light or dark like the page around it. The result stops that. */
export const followPageMode = (element: Element, page: HTMLElement): (() => void) => {
  if (!followers.size) stopWatching = watch();
  followers.set(element, page);
  update();
  return () => {
    followers.delete(element);
    if (!followers.size) stopWatching();
  };
};
