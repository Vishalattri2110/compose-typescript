import { createCodecs } from "../core/codecs.js";
import { makePicturesHere, openPicture } from "../core/make-pictures.js";
import { PictureError } from "../core/picture-error.js";
import { receive } from "../core/receive.js";
import { isSamePicture } from "../core/same-picture.js";

export { PictureError };

/** A Wasm module, or a function that imports one. */
const moduleOf = async (given) => {
  const found = typeof given === "function" ? await given() : given;
  return found.default ?? found;
};
/**
 * One after the other, with a few that wait. Without threads nothing runs at the same time anyway, and two pictures would only need twice the memory.
 */
const createLine = (maxWaiting) => {
  let [last, count] = [Promise.resolve(), 0];
  return (work) => {
    if (count > maxWaiting) return Promise.reject(new PictureError("busy", "Too many pictures are waiting. Try again in a moment."));
    count++;
    const mine = last.then(work).finally(() => count--);
    last = mine.catch(() => {});
    return mine;
  };
};

/**
 * For hosts without threads, such as Cloudflare. `codecs` are Wasm modules that the host has compiled before, by name, or functions that import them:
 *
 *   const codecs = { "webp-write": () => import("./webp-write.wasm"), "jpeg-read": () => import("./jpeg-read.wasm") };
 *   const pictures = createPictures({ codecs, maxPixels: 12_000_000 });
 *
 * A build with `deployTo: "cloudflare"` does that by itself. Nothing can stop a codec in here. The host does, with its own limit for time.
 */
export const createPictures = ({ codecs: modules, maxMemory = 100_000_000, maxWaiting = 5, ...limits }) => {
  const codecs = createCodecs((name) => (modules[name] ? moduleOf(modules[name]) : Promise.reject(new PictureError("type", `This needs the codec ${name}, which was not given.`))), { maxMemory });
  const bytesOf = async (file) => (file instanceof Uint8Array ? file : new Uint8Array(await file.arrayBuffer()));
  const inLine = createLine(maxWaiting);
  const make = (bytes, options) => makePicturesHere(bytes, { ...options, ...limits }, codecs);
  return {
    make: (file, options) => inLine(async () => make(await bytesOf(file), options)),
    receive: (files, options) => inLine(async () => receive(await Promise.all(files.map(bytesOf)), options, { make: (bytes) => make(bytes, options), open: (bytes) => openPicture(bytes, codecs, limits), compare: async (one, other) => isSamePicture(one, other) })),
    close: () => {},
  };
};
