import { button, el, icon } from "../panel/elements.ts";
import { DEVICES, LIMITS, deviceById, deviceOf, withinLimits, type ChosenSize, type Size, type Zoom } from "./sizes.ts";

export interface SizeBarEvents {
  onSize(size: ChosenSize): void;
  onZoom(zoom: Zoom): void;
  onSideBySide(isOn: boolean): void;
}
export interface SizeBarState {
  chosen: ChosenSize;
  /** What the page has now. */
  shown: Size & { zoom: number };
  zoom: Zoom;
  isSideBySide: boolean;
}
const ZOOMS = [1, 0.75, 0.5, 0.25];
const percent = (zoom: number): string => `${Math.round(zoom * 100)}%`;

export const createSizeBar = ({ onSize, onZoom, onSideBySide }: SizeBarEvents) => {
  let shown: Size = { width: 0, height: 0 };
  const devices = el("select", {
    "aria-label": "Size of the page",
    on: {
      change: () => {
        const device = deviceById(devices.value);
        if (device) onSize({ width: device.width, height: device.height });
        else if (devices.value === "fill") onSize({ width: null, height: null });
      },
    },
  }, el("option", { value: "fill" }, "Fill the room"), el("option", { value: "own", disabled: true }, "Own size"));
  for (const [kind, all] of Object.entries(DEVICES)) {
    const group = devices.appendChild(document.createElement("optgroup"));
    group.label = kind;
    group.append(...all.map(({ id, name, width, height }) => el("option", { value: id }, `${name}, ${width} × ${height}`)));
  }

  const field = (label: string, name: keyof Size): HTMLInputElement => {
    const input = el("input", {
      type: "number", class: "px", "aria-label": label, title: label, inputmode: "numeric",
      on: { change: () => { if (input.value) onSize({ ...shown, [name]: withinLimits(Number(input.value)) }); } },
    });
    input.min = String(LIMITS.min);
    input.max = String(LIMITS.max);
    return input;
  };
  const [width, height] = [field("Width in px", "width"), field("Height in px", "height")];
  const turn = button("Turn", () => onSize({ width: shown.height, height: shown.width }), { class: "square", "aria-label": "Turn the page", title: "Turn the page" }, icon("turn"));
  const zooms = el("select", { "aria-label": "Zoom", on: { change: () => onZoom(zooms.value === "fit" ? "fit" : Number(zooms.value)) } },
    el("option", { value: "fit" }, "Fit"), ...ZOOMS.map((zoom) => el("option", { value: String(zoom) }, percent(zoom))));
  const several = button("Several sizes", () => onSideBySide(several.getAttribute("aria-pressed") !== "true"), { class: "several-sizes", "aria-pressed": false, title: "Shows a phone, a tablet, and a desktop next to each other" });

  const put = (input: HTMLInputElement, value: number): void => {
    if (document.activeElement !== input) input.value = String(value);
  };
  return {
    elements: [devices, el("span", { class: "group" }, width, "×", height, turn), zooms, several],
    update({ chosen, shown: next, zoom, isSideBySide }: SizeBarState): void {
      shown = { width: next.width, height: next.height };
      devices.value = chosen.width === null && chosen.height === null ? "fill" : (deviceOf(chosen)?.id ?? "own");
      put(width, next.width);
      put(height, next.height);
      zooms.options[0].textContent = `Fit (${percent(next.zoom)})`;
      zooms.value = String(zoom);
      several.setAttribute("aria-pressed", String(isSideBySide));
    },
  };
};
