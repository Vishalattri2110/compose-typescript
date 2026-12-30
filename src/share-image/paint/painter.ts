import type { Box } from "../layout/box.ts";
import { split } from "../style/split.ts";
import { decorate, fillBackground, type Brush } from "./decoration.ts";
import { drawSvg } from "./drawing.ts";
import { maskOf, type Mask } from "./mask.ts";
import { roundedRect, SHARP } from "./path.ts";
import { picture } from "./placed-picture.ts";
import { cornersOf, shrunk, shrunkCorners, snapped } from "./rects.ts";
import { drawAreas, drawText } from "./text.ts";

/** A box that is drawn on its own. x and y are where the box around it begins. */
interface Layer { box: Box; x: number; y: number; order: number; clips: (Mask | null)[] }

/** Goes through the boxes from back to front. What a box looks like is in the files next to this one. */
export class Painter {
  private readonly brush: Brush;

  constructor(brush: Brush) {
    this.brush = brush;
  }

  paint(root: Box): void {
    const { width, height } = this.brush.canvas;
    // The background of the page goes to its edges, however small its content is.
    fillBackground(this.brush, root.style, { x: 0, y: 0, width, height }, SHARP, { x: 0, y: 0, width, height }, root.element);
    this.context(root, 0, 0, true);
  }

  /** Whether everything inside is drawn as one, so nothing from outside gets in between. */
  private isApart({ style }: Box, isItem: boolean): boolean {
    return style.get("opacity") !== "1" || style.get("translate") !== "none" || style.get("isolation") === "isolate" || (style.get("z-index") !== "auto" && (isItem || style.get("position") !== "static")) || /^(fixed|sticky)$/.test(style.get("position"));
  }

  /** A box with everything in it, from back to front. */
  private context(box: Box, x: number, y: number, isRoot = false): void {
    const { style } = box;
    const [dx, dy = "0"] = style.get("translate") === "none" ? ["0", "0"] : split(style.get("translate"), " ");
    const relative = /^(relative|sticky)$/.test(style.get("position"));
    const move = (side: "left" | "top", other: "right" | "bottom") => (relative ? style.length(side, 0) ?? -(style.length(other, 0) ?? 0) : 0);
    const left = x + box.x + (style.lengthOf(dx, box.width) ?? 0) + move("left", "right");
    const top = y + box.y + (style.lengthOf(dy, box.height) ?? 0) + move("top", "bottom");
    this.brush.canvas.together(Math.max(0, Math.min(1, style.lengthOf(style.get("opacity"), 1) ?? 1)), () => {
      const layers: Layer[] = [];
      this.collect(box, left, top, isRoot, layers, []);
      const inOrder = layers.map((one, i) => ({ ...one, i })).sort((a, b) => a.order - b.order || a.i - b.i);
      const draw = (some: Layer[]) => { for (const one of some) this.clipped(one.clips, () => this.context(one.box, one.x, one.y)); };
      if (!isRoot) this.own(box, left, top);
      draw(inOrder.filter(({ order }) => order < 0));
      this.content(box, left, top, isRoot, false);
      draw(inOrder.filter(({ order }) => order >= 0));
    });
  }

  private clipped(clips: (Mask | null)[], work: () => void): void {
    const [first, ...rest] = clips;
    if (first === undefined) return work();
    this.brush.canvas.within(first, () => this.clipped(rest, work));
  }

  /** Whether it is drawn on its own, above or below what is in the flow around it. */
  private isLayer(child: Box, around: Box): boolean {
    return child.style.get("position") !== "static" || this.isApart(child, around.kind === "flex" || around.kind === "grid");
  }

  /** What cuts off the things inside, or undefined when nothing does. */
  private clipOf(box: Box, x: number, y: number, isRoot: boolean): Mask | null | undefined {
    const { style } = box;
    const isCut = !isRoot && !box.isAnonymous && box.kind !== "picture" && box.kind !== "drawing" && (style.get("overflow-x") !== "visible" || style.get("overflow-y") !== "visible" || style.get("contain").includes("paint"));
    if (!isCut) return undefined;
    const rect = { x, y, width: box.width, height: box.height };
    return maskOf([roundedRect(snapped(shrunk(rect, box.border)), shrunkCorners(cornersOf(style, rect), box.border))], this.brush.canvas);
  }

  /** Every layer that belongs to this box, however deep it is, with what cuts it off. */
  private collect(box: Box, x: number, y: number, isRoot: boolean, layers: Layer[], clips: (Mask | null)[]): void {
    const inside = [...box.children, ...box.lines.flatMap(({ atoms }) => atoms), ...box.absolutes];
    if (!inside.length) return;
    const clip = this.clipOf(box, x, y, isRoot);
    const own = clip === undefined ? clips : [...clips, clip];
    for (const child of inside) {
      if (this.isLayer(child, box)) layers.push({ box: child, x, y, order: Number(child.style.get("z-index")) || 0, clips: own });
      else this.collect(child, x + child.x, y + child.y, false, layers, own);
    }
  }

  /** The box itself, without what is in it. */
  private own(box: Box, x: number, y: number): void {
    const { style } = box;
    if (style.get("visibility") !== "visible" || box.isAnonymous) return;
    const rect = { x, y, width: box.width, height: box.height };
    const corners = cornersOf(style, rect);
    decorate(this.brush, box.element, style, rect, corners, box.border);
    if (box.kind === "picture") picture(this.brush.canvas, box, rect, corners);
    else if (box.kind === "drawing") drawSvg(this.brush.canvas, box.element, shrunk(shrunk(rect, box.border), box.padding), (element, around) => this.brush.cascade.styleOf(element, around), style);
  }

  /** What is in the flow, in the order it was written. */
  private content(box: Box, x: number, y: number, isRoot: boolean, isWhole = true): void {
    if (isWhole) this.own(box, x, y);
    const clip = this.clipOf(box, x, y, isRoot);
    const visit = (child: Box) => {
      if (!this.isLayer(child, box)) this.content(child, x + child.x, y + child.y, false);
    };
    const inside = () => {
      box.children.forEach(visit);
      const [left, top] = [x + box.border.left + box.padding.left, y + box.border.top + box.padding.top];
      const isSeen = box.style.get("visibility") === "visible";
      for (const line of box.lines) {
        if (isSeen) drawAreas(this.brush, line, left, top);
        line.atoms.forEach(visit);
        drawText(this.brush, line, left, top);
      }
    };
    if (clip === undefined) inside();
    else this.brush.canvas.within(clip, inside);
  }
}
