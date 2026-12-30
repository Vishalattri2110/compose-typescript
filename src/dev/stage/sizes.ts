import type { BreakpointQuery } from "./link.ts";

export interface Size {
  width: number;
  height: number;
}
/** null: as large as there is room. */
export interface ChosenSize {
  width: number | null;
  height: number | null;
}
export interface Device extends Size {
  id: string;
  name: string;
}
/** Sizes that many devices have, and no names of products. */
export const DEVICES: Record<"Phone" | "Tablet" | "Desktop", readonly Device[]> = {
  Phone: [
    { id: "phone-small", name: "Small phone", width: 360, height: 640 },
    { id: "phone", name: "Phone", width: 390, height: 844 },
    { id: "phone-large", name: "Large phone", width: 430, height: 932 },
  ],
  Tablet: [
    { id: "tablet-small", name: "Small tablet", width: 744, height: 1133 },
    { id: "tablet", name: "Tablet", width: 820, height: 1180 },
    { id: "tablet-large", name: "Large tablet", width: 1024, height: 1366 },
  ],
  Desktop: [
    { id: "laptop", name: "Laptop", width: 1280, height: 800 },
    { id: "desktop", name: "Desktop", width: 1440, height: 900 },
    { id: "desktop-large", name: "Large desktop", width: 1920, height: 1080 },
  ],
};
const ALL = Object.values(DEVICES).flat();
export const deviceById = (id: string): Device | undefined => ALL.find((device) => device.id === id);
/** Also when it was turned. */
export const deviceOf = ({ width, height }: ChosenSize): Device | undefined =>
  ALL.find((device) => (device.width === width && device.height === height) || (device.width === height && device.height === width));
/** What a phone and a tablet have is more than their size. */
export const isHandheld = (size: ChosenSize): boolean => [...DEVICES.Phone, ...DEVICES.Tablet].includes(deviceOf(size)!);

/** The widths that belong to one name. */
export interface Stretch {
  /** "below sm", "sm", and so on. */
  name: string;
  from: number;
  /** null: without end. */
  to: number | null;
}
/**
 * @param textSize What the browser takes for 1rem in a media query: the text size that people chose, whatever the page does.
 */
export const stretchesOf = (breakpoints: readonly BreakpointQuery[], textSize: number): Stretch[] => {
  const steps = breakpoints.flatMap(({ name, query }) => {
    const [, number, unit] = /^\(min-width:\s*([\d.]+)(px|rem|em)\)$/.exec(query) ?? [];
    // Something like calc() cannot be told without asking the page at every width.
    return number ? [{ name, from: Math.ceil(Number(number) * (unit === "px" ? 1 : textSize)) }] : [];
  });
  if (!steps.length) return [];
  return [{ name: `below ${steps[0].name}`, from: 0 }, ...steps]
    .map(({ name, from }, i) => ({ name, from, to: steps[i] ? steps[i].from - 1 : null }))
    .filter(({ from, to }) => to === null || to >= from);
};
export const stretchAt = (stretches: readonly Stretch[], width: number): Stretch | undefined =>
  stretches.find(({ from, to }) => width >= from && (to === null || width <= to));
/** The nearest width at which the name changes, to either side. */
export const nextStep = (stretches: readonly Stretch[], width: number, by: 1 | -1): number | undefined => {
  const starts = stretches.map(({ from }) => from).filter(Boolean);
  return by > 0 ? starts.find((from) => from > width) : starts.findLast((from) => from < width);
};

export const LIMITS = { min: 240, max: 4000 };
export const withinLimits = (value: number): number => Math.round(Math.max(LIMITS.min, Math.min(LIMITS.max, value)));

export type Zoom = "fit" | number;
/** The size of the page in its own px, and how much smaller it is drawn. */
export const fitInto = (free: Size, chosen: ChosenSize, zoom: Zoom): Size & { zoom: number } => {
  const room = { width: Math.max(1, free.width), height: Math.max(1, free.height) };
  const fits = Math.min(1, room.width / (chosen.width ?? room.width), room.height / (chosen.height ?? room.height));
  const drawn = zoom === "fit" ? fits : zoom;
  return { width: chosen.width ?? Math.round(room.width / drawn), height: chosen.height ?? Math.round(room.height / drawn), zoom: drawn };
};
/** One zoom for all of them, so they can be compared. Smaller than a quarter nobody sees anything, and then the stage scrolls. */
export const fitTogether = (free: Size, sizes: readonly Size[], gap: number): number => {
  const width = sizes.reduce((sum, size) => sum + size.width, 0);
  const height = Math.max(...sizes.map((size) => size.height));
  return Math.max(0.25, Math.min(1, (free.width - gap * (sizes.length - 1)) / width, free.height / height));
};
