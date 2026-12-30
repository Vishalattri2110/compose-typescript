import type { Fonts } from "../text/fonts.ts";
import { across, borderOf, down, sidesOf, type Box, type Sides } from "./box.ts";
import { gridOf } from "./grid-places.ts";
import { textWidths } from "./lines.ts";
import { piecesOf, type Piece } from "./text-pieces.ts";
import { sizeTracks } from "./tracks.ts";

interface Widths { min: number; max: number }
export type Room = number | undefined;

export const outerEdges = (box: Box): number => across(box.padding) + across(box.border);
export const innerEdges = (box: Box): number => down(box.padding) + down(box.border);

/** How large a box wants to be, from what it says and from what is in it. Nothing gets its place here. */
export class Sizes {
  private readonly texts = new Map<Box, Piece[]>();
  private readonly known = new Map<Box, Widths>();

  constructor(readonly fonts: Fonts, readonly screen: { width: number; height: number }) {}

  prepare(box: Box, base: number): Sides {
    box.padding = sidesOf(box.style, "padding", base);
    box.border = borderOf(box.style);
    return sidesOf(box.style, "margin", base);
  }

  /** A width or a height that was said, as that of the outer edge. null for one that follows from something else. */
  said(box: Box, property: string, base: Room): number | null {
    const { style } = box;
    const isWidth = property.endsWith("width");
    const edges = isWidth ? outerEdges(box) : innerEdges(box);
    const value = style.get(property);
    if (isWidth && /^(fit|max|min)-content$/.test(value)) {
      const { min, max } = this.contentWidths(box);
      return edges + (value === "min-content" ? min : value === "max-content" || base === undefined ? max : Math.max(min, Math.min(max, base - edges)));
    }
    const size = style.length(property, base);
    if (size === null) return null;
    return Math.max(edges, style.get("box-sizing") === "border-box" ? size : size + edges);
  }

  limited(box: Box, axis: "width" | "height", size: number, base: Room): number {
    const [min, max] = [this.said(box, `min-${axis}`, base), this.said(box, `max-${axis}`, base)];
    return Math.max(min ?? 0, Math.min(max ?? Infinity, size));
  }

  heightOf(box: Box, base: Room): number | null {
    const height = this.said(box, "height", base);
    return height === null ? null : this.limited(box, "height", height, base);
  }

  /** Width divided by height. */
  ratioOf({ style, picture, element }: Box): number | null {
    const [, isAutoToo, across, down = "1"] = /^(auto\s+)?([\d.]+)(?:\s*\/\s*([\d.]+))?$/.exec(style.get("aspect-ratio")) ?? [];
    if (picture && (isAutoToo || !across)) return picture.width / picture.height;
    if (across) return Number(across) / Number(down);
    if (element.tag !== "svg") return null;
    const [, , width, height] = (element.attributes.get("viewBox") ?? "").trim().split(/[\s,]+/).map(Number);
    return width > 0 && height > 0 ? width / height : null;
  }

  /** One side from the other. For a picture it is that of the picture itself, without its padding. */
  byRatio(box: Box, other: number, axis: "width" | "height", ratio: number): number {
    const isInside = box.picture !== null || box.kind === "drawing" || box.style.get("box-sizing") !== "border-box";
    const [taken, added] = isInside ? (axis === "height" ? [outerEdges(box), innerEdges(box)] : [innerEdges(box), outerEdges(box)]) : [0, 0];
    return (axis === "height" ? (other - taken) / ratio : (other - taken) * ratio) + added;
  }

  piecesIn(box: Box): Piece[] {
    let pieces = this.texts.get(box);
    if (!pieces) {
      pieces = piecesOf(box.items, this.fonts, (atom) => {
        const margin = this.prepare(atom, 0);
        return this.widthIn(atom, this.screen.width, false) + across(margin);
      });
      this.texts.set(box, pieces);
    }
    return pieces;
  }

  /** How narrow and how wide the content can be, without the edges of the box. */
  contentWidths(box: Box): Widths {
    const before = this.known.get(box);
    if (before) return before;
    const { style } = box;
    let widths: Widths = { min: 0, max: 0 };
    if (style.get("contain").includes("size") || style.get("contain") === "strict") widths = { min: 0, max: 0 };
    else if (box.kind === "inline") widths = textWidths(this.piecesIn(box), style);
    else if (box.kind === "picture" || box.kind === "drawing") {
      const width = box.picture?.width ?? 300;
      widths = { min: width, max: width };
    } else {
      const all = box.children.map((child) => this.outerWidths(child));
      const gap = style.length("column-gap", 0) ?? 0;
      const [sum, most] = [(key: keyof Widths) => all.reduce((total, one) => total + one[key], 0) + gap * Math.max(0, all.length - 1), (key: keyof Widths) => Math.max(0, ...all.map((one) => one[key]))];
      if (box.kind === "flex" && style.get("flex-direction").startsWith("row")) widths = { min: style.get("flex-wrap") === "nowrap" ? sum("min") : most("min"), max: sum("max") };
      else if (box.kind === "grid") {
        const { tracks, places } = gridOf(box, undefined, this.screen.width);
        const total = (key: keyof Widths) => sizeTracks(tracks, box.children.map((_, i) => ({ from: places[i].column, span: places[i].span, min: all[i][key], max: all[i][key] })), gap, undefined, false).reduce((a, b) => a + b, 0) + gap * Math.max(0, tracks.length - 1);
        widths = { min: total("min"), max: total("max") };
      } else widths = { min: most("min"), max: most("max") };
    }
    this.known.set(box, widths);
    return widths;
  }

  /** The same for a child, with its edges, margins, and what it says about its width. */
  outerWidths(box: Box): Widths {
    const margin = across(this.prepare(box, 0));
    const said = this.said(box, "width", undefined);
    const height = this.heightOf(box, undefined);
    const ratio = this.ratioOf(box);
    const own = said !== null ? { min: said, max: said } : height !== null && ratio ? { min: this.byRatio(box, height, "width", ratio), max: this.byRatio(box, height, "width", ratio) } : this.contentWidths(box);
    const edges = said !== null || (height !== null && ratio) ? 0 : outerEdges(box);
    const limit = (size: number) => this.limited(box, "width", size + edges, undefined) + margin;
    // A width in percent says nothing here, and a picture with one may become as small as nothing.
    const isPart = said === null && (/%/.test(box.style.get("width")) || (/%/.test(box.style.get("max-width")) && (box.kind === "picture" || box.kind === "drawing")));
    return { min: isPart && box.kind !== "inline" && box.kind !== "flex" && box.kind !== "grid" && box.kind !== "block" ? margin + edges : limit(own.min), max: limit(own.max) };
  }

  /** The width of a box in this much room. `fills`: a block takes all of it. */
  widthIn(box: Box, room: number, fills: boolean, height: number | null = this.heightOf(box, undefined)): number {
    const margin = across(this.prepare(box, room));
    let width = this.said(box, "width", room);
    const ratio = this.ratioOf(box);
    const isReplaced = box.kind === "picture" || box.kind === "drawing";
    if (width === null && ratio && height !== null) width = this.byRatio(box, height, "width", ratio);
    if (width === null) {
      const { min, max } = this.contentWidths(box);
      const edges = outerEdges(box);
      width = isReplaced ? max + edges : fills ? Math.max(edges, room - margin) : Math.max(min + edges, Math.min(max + edges, room - margin));
    }
    return this.limited(box, "width", width, room);
  }
}
