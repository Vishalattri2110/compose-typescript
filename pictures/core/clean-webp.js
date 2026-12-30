import { PictureError } from "./picture-error.js";

const NEEDED = new Set(["VP8X", "ALPH", "VP8 ", "VP8L"]);

/** Only what draws the picture: no place, no camera, no profile, and nothing hidden behind its end. */
export const cleanWebp = (bytes) => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const kept = [];
  const end = Math.min(bytes.length, 8 + view.getUint32(4, true));
  for (let at = 12; at + 8 <= end;) {
    const length = view.getUint32(at + 4, true);
    const next = at + 8 + length + (length & 1);
    if (next > end) throw new PictureError("broken", "The WebP is not complete.");
    if (NEEDED.has(String.fromCharCode(...bytes.subarray(at, at + 4)))) kept.push(bytes.slice(at, next));
    at = next;
  }
  // The first byte of VP8X says which other parts there are. Only transparency is left.
  for (const part of kept) if (part[3] === 0x58) part[8] &= 0x10;
  const size = kept.reduce((sum, part) => sum + part.length, 12);
  const out = new Uint8Array(size);
  out.set(bytes.subarray(0, 12));
  new DataView(out.buffer).setUint32(4, size - 8, true);
  let at = 12;
  for (const part of kept) {
    out.set(part, at);
    at += part.length;
  }
  return out;
};
