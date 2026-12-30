import { button, el } from "../panel/elements.ts";
import { stretchAt, type Stretch } from "./sizes.ts";

export interface Ruler {
  readonly element: HTMLElement;
  update(stretches: readonly Stretch[], width: number): void;
}

/** What a stretch without an end, and the one from 0, get at most. Otherwise they would push the others together. */
const LAST = 320;
const spanOf = ({ from, to }: Stretch): number => (to === null ? LAST : from === 0 ? Math.min(to, LAST * 1.5) : to - from + 1);

/**
 * All breakpoints of the app in a row, with the width just below and just above each of them to click on. It is no scale in px: the
 * widest breakpoint has to be on it also when there is little room.
 */
export const createRuler = (onWidth: (width: number) => void): Ruler => {
  const element = el("div", { class: "ruler", role: "toolbar", "aria-label": "Breakpoints of this app" });
  let drawn = "";
  const steps = (): HTMLButtonElement[] => [...element.querySelectorAll("button")];

  element.addEventListener("keydown", (event) => {
    const all = steps();
    const at = all.indexOf(event.target as HTMLButtonElement);
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: all.length - 1 }[event.key];
    if (to === undefined || at < 0) return;
    event.preventDefault();
    const next = all[(to + all.length) % all.length];
    for (const each of all) each.tabIndex = each === next ? 0 : -1;
    next.focus();
  });

  const step = (width: number, label: string, side: "start" | "end"): HTMLButtonElement =>
    button(String(width), () => onWidth(width), { class: `step ${side}`, "aria-label": label, title: label, tabindex: -1 });
  const draw = (stretches: readonly Stretch[]): void => {
    element.replaceChildren(...stretches.map((stretch, i) => {
      const { name, from, to } = stretch;
      const part = el("div", { class: "stretch", role: "group", "aria-label": name },
        from > 0 && step(from, `${from} px, the first width of ${name}`, "start"),
        el("span", { class: "stretch-name" }, name),
        to !== null && step(to, `${to} px, just below ${stretches[i + 1].name}`, "end"),
        el("i", { class: "here" }));
      part.style.flexGrow = String(spanOf(stretch));
      return part;
    }));
    const [first] = steps();
    if (first) first.tabIndex = 0;
  };

  return {
    element,
    update(stretches, width) {
      const now = JSON.stringify(stretches);
      if (now !== drawn) draw(stretches);
      drawn = now;
      element.hidden = !stretches.length;
      const current = stretchAt(stretches, width);
      stretches.forEach((stretch, i) => {
        const part = element.children[i] as HTMLElement;
        if (stretch !== current) return part.removeAttribute("aria-current");
        part.setAttribute("aria-current", "true");
        const here = part.querySelector<HTMLElement>(".here")!;
        here.style.left = `${Math.min(1, (width - stretch.from) / spanOf(stretch)) * 100}%`;
      });
    },
  };
};
