import { CannotDraw } from "../cannot-draw.ts";
import type { Style } from "../style/cascade.ts";
import { callOf, split } from "../style/split.ts";

/** A column or a row: at least `min`, and at most `max`, or a share of what is left. */
export interface Track { min: number | "auto" | "min-content" | "max-content"; max: number | "auto" | "min-content" | "max-content"; share: number }

const MOST = 200;

const oneTrack = (word: string, style: Style, room: number | undefined): Track => {
  const call = callOf(word);
  if (call?.name === "minmax") {
    const [min, max] = split(call.inside, ",").map((part) => oneTrack(part, style, room));
    return { min: min.min, max: max.max, share: max.share };
  }
  if (/^[\d.]+fr$/.test(word)) return { min: "auto", max: "auto", share: parseFloat(word) };
  if (word === "auto" || word === "min-content" || word === "max-content") return { min: word, max: word, share: 0 };
  const size = style.lengthOf(word, room);
  return size === null ? { min: "auto", max: "auto", share: 0 } : { min: size, max: size, share: 0 };
};

export const readTracks = (value: string, style: Style, room: number | undefined, gap: number): Track[] => {
  if (value === "none") return [];
  return split(value, " ").flatMap((word): Track[] => {
    if (word.startsWith("[")) return [];
    const call = callOf(word);
    if (call?.name !== "repeat") return [oneTrack(word, style, room)];
    const [count, inside] = split(call.inside, ",").length === 2 ? split(call.inside, ",") : [split(call.inside, ",")[0], call.inside.slice(call.inside.indexOf(",") + 1).trim()];
    const tracks = split(inside, " ").map((one) => oneTrack(one, style, room));
    if (/^\d+$/.test(count)) return Array.from({ length: Math.min(MOST, Number(count)) }, () => tracks).flat();
    if (!/^auto-fi(ll|t)$/.test(count) || room === undefined) throw new CannotDraw(`grid-template-columns: ${value} cannot be drawn.`);
    const size = tracks.reduce((all, { min, max }) => all + (typeof min === "number" ? min : typeof max === "number" ? max : 0), 0);
    if (!size) throw new CannotDraw(`grid-template-columns: ${value} cannot be drawn.`);
    return Array.from({ length: Math.max(1, Math.min(MOST, Math.floor((room + gap) / (size + gap * tracks.length)))) }, () => tracks).flat();
  });
};

export interface Need { from: number; span: number; min: number; max: number }

/** How wide every column gets, or how high every row. `room` is undefined where that depends on what is inside. */
export const sizeTracks = (tracks: Track[], needs: Need[], gap: number, room: number | undefined, isStretched: boolean): number[] => {
  const needed = (i: number, kind: "min" | "max") => Math.max(0, ...needs.filter(({ from, span }) => from === i && span === 1).map((need) => need[kind]));
  const low = tracks.map(({ min }, i) => (typeof min === "number" ? min : needed(i, min === "max-content" ? "max" : "min")));
  const high = tracks.map(({ max }, i) => Math.max(low[i], typeof max === "number" ? max : needed(i, max === "min-content" ? "min" : "max")));
  const gaps = gap * Math.max(0, tracks.length - 1);
  const total = (sizes: number[]) => sizes.reduce((all, size) => all + size, 0);
  for (const { from, span, min, max } of needs) {
    if (span < 2) continue;
    const inside = Array.from({ length: span }, (_, i) => from + i).filter((i) => i < tracks.length);
    for (const [sizes, need] of [[low, min], [high, max]] as const) {
      const missing = need - gap * (span - 1) - inside.reduce((all, i) => all + sizes[i], 0);
      const open = inside.filter((i) => typeof tracks[i].max !== "number");
      if (missing > 0) for (const i of open) sizes[i] += missing / open.length;
    }
  }
  const sizes = [...low];
  const shares = total(tracks.map(({ share }) => share));
  if (room === undefined) {
    // As wide as the widest of them needs, for the shares to come out right.
    const one = Math.max(0, ...tracks.map(({ share }, i) => (share ? high[i] / Math.max(1, share) : 0)));
    return tracks.map(({ share }, i) => (share ? Math.max(low[i], one * share) : high[i]));
  }
  let free = room - gaps - total(sizes);
  if (free > 0) {
    const open = tracks.map(({ share }, i) => (share ? 0 : high[i] - low[i]));
    const wanted = total(open);
    const given = Math.min(free, wanted);
    if (wanted) open.forEach((more, i) => { sizes[i] += (more / wanted) * given; });
    free -= given;
  }
  if (shares) {
    const fixed = new Set<number>();
    for (;;) {
      const left = room - gaps - total(sizes.map((size, i) => (!tracks[i].share || fixed.has(i) ? size : 0)));
      const parts = Math.max(1, total(tracks.map(({ share }, i) => (fixed.has(i) ? 0 : share))));
      const small = tracks.findIndex(({ share }, i) => share && !fixed.has(i) && (left / parts) * share < low[i]);
      if (small < 0) {
        tracks.forEach(({ share }, i) => { if (share && !fixed.has(i)) sizes[i] = Math.max(0, (left / parts) * share); });
        break;
      }
      sizes[small] = low[small];
      fixed.add(small);
    }
  } else if (free > 0 && isStretched) {
    const open = tracks.flatMap(({ max }, i) => (max === "auto" ? [i] : []));
    for (const i of open) sizes[i] += free / open.length;
  }
  return sizes;
};
