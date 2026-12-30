import type { Fonts } from "../text/fonts.ts";
import { baselineOf } from "./baseline.ts";
import type { Box } from "./box.ts";
import { flex } from "./flex.ts";
import { placeFree } from "./free.ts";
import { grid } from "./grid.ts";
import { layoutLines } from "./lines.ts";
import { innerEdges, outerEdges, Sizes, type Room } from "./sizes.ts";
import { stack } from "./stack.ts";

/** Works out the size and place of every box. It is the part of CSS that Row, Column, Box, Grid, and text are written in. */
export class Layout {
  readonly sizes: Sizes;

  constructor(fonts: Fonts, screen: { width: number; height: number }) {
    this.sizes = new Sizes(fonts, screen);
  }

  run(root: Box): void {
    this.place(root, this.sizes.widthIn(root, this.sizes.screen.width, true), this.sizes.heightOf(root, undefined));
  }

  /** Gives a box its width and works out its height, and everything inside. `height` is null where the content decides. */
  place(box: Box, width: number, height: number | null): void {
    box.width = width;
    const inner = Math.max(0, width - outerEdges(box));
    const edges = innerEdges(box);
    if (height === null && (box.kind === "picture" || box.kind === "drawing" || box.style.get("aspect-ratio") !== "auto")) {
      const ratio = this.sizes.ratioOf(box);
      height = ratio ? this.sizes.limited(box, "height", this.sizes.byRatio(box, width, "height", ratio), undefined) : box.picture ? box.picture.height + edges : 150 + edges;
    }
    const room = height === null ? undefined : Math.max(0, height - edges);
    const content = this.inside(box, inner, room);
    box.height = height ?? this.sizes.limited(box, "height", content + edges, undefined);
    if (height === null && box.height !== content + edges && (box.kind === "flex" || box.kind === "grid")) this.inside(box, inner, box.height - edges);
    for (const child of box.absolutes) placeFree(this, child, box);
  }

  /** Lays out what is inside. Returns the height it takes. */
  private inside(box: Box, width: number, height: Room): number {
    const at = { x: box.border.left + box.padding.left, y: box.border.top + box.padding.top };
    if (box.kind === "inline") {
      const used = layoutLines(box, this.sizes.piecesIn(box), {
        width, fonts: this.sizes.fonts, baselineOf: (atom) => baselineOf(atom) ?? atom.height,
        place: (atom) => this.place(atom, this.sizes.widthIn(atom, width, false), this.sizes.heightOf(atom, undefined)),
      });
      for (const line of box.lines) for (const atom of line.atoms) {
        atom.x += at.x;
        atom.y += at.y;
      }
      return used;
    }
    if (box.kind === "flex") return flex(this, box, width, height, at);
    if (box.kind === "grid") return grid(this, box, width, height, at);
    if (box.kind === "block") return stack(this, box, width, height, at);
    return 0;
  }
}
