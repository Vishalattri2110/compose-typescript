/** Says on the page that something is pretended, also when the panel is closed. */
import { button, el } from "../panel/elements.ts";
import { COLORS, COLORS_IN_BOTH_MODES } from "../panel/panel-css.ts";
import { onPretend, pretendRules, setPretendRules } from "./pretend.ts";
import { ruleWords } from "./pretend-rules.ts";

const TAG = "compose-typescript-pretend";
const CSS = `
:host { all: initial; color-scheme: light dark !important; }
:host([data-theme="light"]) { color-scheme: light !important; }
:host([data-theme="dark"]) { color-scheme: dark !important; }
.sign {
  ${COLORS}
  position: fixed; z-index: 2147483645; left: calc(50% + var(--left, 0px) / 2 - var(--right, 0px) / 2); bottom: calc(16px + var(--bottom, 0px) + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%); box-sizing: border-box;
  width: max-content; max-width: min(32rem, 100vw - 128px - var(--left, 0px) - var(--right, 0px));
  display: flex; align-items: center; gap: 4px 10px; padding: 5px 5px 5px 14px; border: 1px solid var(--warning); border-radius: 20px; background: var(--often); color: var(--text);
  font: .8125em/1.4 system-ui, sans-serif; text-align: start; direction: ltr; box-shadow: 0 1px 4px rgb(0 0 0 / .2);
}
@supports (color: light-dark(#000, #fff)) { .sign { ${COLORS_IN_BOTH_MODES} } }
span { min-width: 0; overflow-wrap: anywhere; }
button { flex: none; min-height: 28px; margin: 0; padding: 0 12px; font: inherit; color: var(--text); background: var(--surface); border: 1px solid var(--field); border-radius: 14px; cursor: pointer; }
button:hover { background: var(--raised); }
button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
@media print { .sign { display: none; } }
`;

let host: HTMLElement | null = null;
/** What the panel takes of the window while it lies over the page. */
export const keepSignClear = (room: { left?: number; right?: number; bottom?: number }): void => {
  for (const side of ["left", "right", "bottom"] as const) host?.style.setProperty(`--${side}`, `${room[side] ?? 0}px`);
};

/** Returns a function that takes it away. */
export const showPretendSign = (): (() => void) => {
  const own = (host = document.createElement(TAG));
  const words = el("span");
  const stop = button("Stop", () => setPretendRules([]), { "aria-label": "Stop pretending" });
  const sign = el("div", { class: "sign", role: "status" }, words, stop);
  // Closed, like the rest of the developer tools: nothing on the page finds it.
  own.attachShadow({ mode: "closed" }).append(el("style", {}, CSS), sign);
  for (const type of ["pointerdown", "pointerup", "mousedown", "mouseup", "click", "touchstart", "touchend", "keydown", "keyup", "keypress", "focusin", "focusout"]) {
    own.addEventListener(type, (event) => event.stopPropagation(), { passive: true });
  }
  const followTheme = (): void => {
    const { theme } = document.documentElement.dataset;
    if (theme) own.dataset.theme = theme;
    else delete own.dataset.theme;
  };
  const watcher = new MutationObserver(followTheme);
  watcher.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  const update = (): void => {
    const rules = pretendRules();
    if (!rules.length) return own.remove();
    words.textContent = `Pretending. ${rules.length > 2 ? `${rules.length} rules` : rules.map(ruleWords).join("; ")}`;
    followTheme();
    if (!own.isConnected) document.documentElement.append(own);
  };
  update();
  const unlisten = onPretend(update);
  return () => {
    unlisten();
    watcher.disconnect();
    own.remove();
    host = null;
  };
};
