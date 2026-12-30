import type { Box } from "./box.ts";

/** From the top of a box to the line that its first letters stand on. null when there is no text in it. */
export const baselineOf = (box: Box): number | null => {
  if (box.kind === "inline") return box.lines.length ? box.border.top + box.padding.top + box.lines[0].baseline : null;
  for (const child of box.children) {
    const inside = baselineOf(child);
    if (inside !== null) return child.y + inside;
  }
  return null;
};
