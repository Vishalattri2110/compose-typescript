import { availableParallelism } from "node:os";
import { LIMITS, readOptions, sizesFor } from "../core/options.js";
import { PictureError } from "../core/picture-error.js";
import { receive } from "../core/receive.js";
import { createPool } from "./pool.js";

export { PictureError };

/** Bytes that are given over to a thread must not be the ones of the caller. */
const bytesOf = async (file) => new Uint8Array(file instanceof Uint8Array ? file : file instanceof ArrayBuffer ? file : await file.arrayBuffer());
const sizeOf = (file) => file.size ?? file.byteLength;

/** A few at once, a few more that wait, and then no more. */
const createDoor = (atOnce, maxWaiting) => {
  const waiting = [];
  let inside = 0;
  return async (signal, work) => {
    if (inside >= atOnce) {
      if (waiting.length >= maxWaiting) throw new PictureError("busy", "Too many pictures are waiting. Try again in a moment.");
      await new Promise((go, reject) => {
        waiting.push(go);
        signal.addEventListener("abort", () => {
          const at = waiting.indexOf(go);
          if (at < 0) return;
          waiting.splice(at, 1);
          reject(signal.reason);
        }, { once: true });
      });
    } else inside++;
    try {
      return await work();
    } finally {
      if (waiting.length) waiting.shift()();
      else inside--;
    }
  };
};

/**
 * Makes pictures smaller in threads of their own, so a server goes on answering. The limits are for files of strangers:
 *
 *   const pictures = createPictures({ atOnce: 2, timeoutMillis: 20_000 });
 *   const made = await pictures.make(file, { widths: [480, 1200], formats: ["webp"] });
 */
export const createPictures = ({
  threads = Math.max(1, availableParallelism() - 1), atOnce = 2, maxWaiting = 20, timeoutMillis = 30_000, maxMemory = 1_073_741_824, ...given
} = {}) => {
  const limits = { ...LIMITS, ...given };
  const pool = createPool({ threads, maxMemory });
  const enter = createDoor(atOnce, maxWaiting);

  const within = (given, work) => {
    const control = new AbortController();
    const timer = setTimeout(() => control.abort(new PictureError("time", `The picture took longer than ${timeoutMillis / 1000} s.`)), timeoutMillis);
    const signal = given ? AbortSignal.any([control.signal, given]) : control.signal;
    // One part that fails ends the others, which nobody needs any more.
    return enter(signal, () => work(signal)).catch((error) => { control.abort(error); throw error; }).finally(() => clearTimeout(timer));
  };
  const open = (bytes, signal) => pool.run({ kind: "open", bytes, limits }, signal);
  const makeAll = async (bytes, options, signal) => {
    const { widths, formats, quality } = readOptions(options);
    const pixels = await open(bytes, signal);
    const outputs = sizesFor(pixels, widths).flatMap((size) => formats.map((format) => ({ ...size, format, quality: quality[format] })));
    return Promise.all(outputs.map((output) => pool.run({ kind: "write", pixels, output }, signal)));
  };
  const checked = (files) => {
    for (const file of files) if (sizeOf(file) > limits.maxBytes) throw new PictureError("size", `The file has ${(sizeOf(file) / 1e6).toFixed(1)} MB. No more than ${(limits.maxBytes / 1e6).toFixed(1)} MB are allowed.`);
  };

  return {
    /** Every size in every format, from a File, a Blob, or bytes. */
    make: async (file, options, { signal } = {}) => {
      readOptions(options);
      checked([file]);
      return within(signal, async (signal) => makeAll(await bytesOf(file), options, signal));
    },
    /** The files of an upload, whether the browser has made them already or sent the original. */
    receive: async (files, options, { signal } = {}) => {
      readOptions(options);
      checked(files);
      return within(signal, async (signal) => receive(await Promise.all(files.map(bytesOf)), options, {
        make: (bytes) => makeAll(bytes, options, signal), open: (bytes) => open(bytes, signal), compare: (one, other) => pool.run({ kind: "compare", one, other }, signal),
      }));
    },
    /** Ends the threads. They also end by themselves when nothing is to do. */
    close: pool.close,
  };
};
