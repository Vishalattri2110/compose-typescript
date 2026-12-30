import type { Color } from "../style/colors.ts";
import type { Mask } from "./mask.ts";

/** The color at a pixel, with its alpha. */
export type Paint = (x: number, y: number) => Color;

const held = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Pixels with their alpha multiplied in. Colors are mixed in the numbers of sRGB, as browsers do. */
export class Canvas {
  private data: Float32Array;
  private readonly below: Float32Array[] = [];
  private readonly clips: Mask[] = [];
  constructor(readonly width: number, readonly height: number) {
    this.data = new Float32Array(width * height * 4);
  }

  fill(mask: Mask | null, paint: Color | Paint, alpha = 1): void {
    if (!mask) return;
    const isPlain = typeof paint !== "function";
    if (isPlain && !paint[3]) return;
    const { data, width } = this;
    for (let row = 0; row < mask.height; row++) {
      const y = mask.y + row;
      if (y < 0 || y >= this.height) continue;
      for (let i = 0; i < mask.width; i++) {
        const x = mask.x + i;
        let cover = mask.data[row * mask.width + i] * alpha;
        if (cover <= 0 || x < 0 || x >= width) continue;
        for (const clip of this.clips) {
          const [u, v] = [x - clip.x, y - clip.y];
          cover *= u < 0 || v < 0 || u >= clip.width || v >= clip.height ? 0 : clip.data[v * clip.width + u];
        }
        if (cover <= 0) continue;
        const color = isPlain ? paint : paint(x, y);
        const own = held(color[3]) * cover;
        const rest = 1 - own;
        const at = (y * width + x) * 4;
        data[at] = held(color[0]) * own + data[at] * rest;
        data[at + 1] = held(color[1]) * own + data[at + 1] * rest;
        data[at + 2] = held(color[2]) * own + data[at + 2] * rest;
        data[at + 3] = own + data[at + 3] * rest;
      }
    }
  }
  /** Draws nothing outside of the mask until `work` is done. */
  within(mask: Mask | null, work: () => void): void {
    if (!mask) return;
    this.clips.push(mask);
    work();
    this.clips.pop();
  }
  /** Draws `work` as one thing, and then lets what is below shine through. */
  together(alpha: number, work: () => void): void {
    if (alpha >= 1) return work();
    this.below.push(this.data);
    this.data = new Float32Array(this.data.length);
    work();
    const [top, under] = [this.data, this.below.pop()!];
    for (let at = 0; at < top.length; at += 4) {
      const own = top[at + 3] * alpha;
      if (!own) continue;
      for (let i = 0; i < 4; i++) under[at + i] = top[at + i] * alpha + under[at + i] * (1 - own);
    }
    this.data = under;
  }
  /** On white, because a PNG for a link is shown on whatever a program likes. */
  bytes(): Uint8Array {
    // Half a step goes up, also when it became a little less on the way.
    const byteOf = (v: number) => Math.round(held(v) * 255 + 0.002);
    const out = new Uint8Array(this.data.length);
    for (let at = 0; at < out.length; at += 4) {
      const rest = 1 - this.data[at + 3];
      for (let i = 0; i < 3; i++) out[at + i] = byteOf(this.data[at + i] + rest);
      out[at + 3] = 255;
    }
    return out;
  }
}
