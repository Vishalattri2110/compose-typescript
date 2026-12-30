import { el } from "../panel/elements.ts";
import type { PageSwitch } from "./link.ts";

/** The lines of a <dl>, one for each switch. */
export const switchRows = (switches: readonly PageSwitch[]): HTMLElement[] => switches.flatMap(({ id, label, options, value, change }) => {
  const select = el("select", { "aria-label": label, "data-id": id, on: { change: () => change(select.value) } }, ...options.map(([each, name]) => el("option", { value: each }, name)));
  select.value = value;
  return [el("dt", {}, label), el("dd", {}, select)];
});
