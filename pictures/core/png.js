import { pack, unpack } from "./pack.js";
import { PictureError } from "./picture-error.js";
import { openPng, startPng } from "./shared/png.js";

const MOST_PROFILE = 4_000_000;

/** Pixels as 8 bits of red, green, blue, and alpha, together with what the file says about its colors. */
export const readPng = async (bytes) => {
  try {
    const { packed, size, finish, profile, gamma } = openPng(bytes);
    const pixels = finish(await unpack(packed, size));
    return { pixels, profile: profile && (await unpack([profile], MOST_PROFILE).catch(() => null)), gamma };
  } catch (cause) {
    throw new PictureError("broken", `The PNG is broken: ${cause instanceof TypeError ? "it cannot be unpacked" : cause.message}.`, { cause });
  }
};

export const writePng = async (pixels) => {
  const { lines, finish } = startPng(pixels);
  return finish(await pack(lines));
};
