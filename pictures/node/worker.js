import { parentPort, workerData } from "node:worker_threads";
import { createCodecs } from "../core/codecs.js";
import { openPicture, writePicture } from "../core/make-pictures.js";
import { toPlainError } from "../core/picture-error.js";
import { isSamePicture } from "../core/same-picture.js";

/** They are compiled once, by the program, and all threads share the result. */
const asked = new Map();
const askFor = (name) => new Promise((resolve, reject) => {
  asked.set(name, { resolve, reject });
  parentPort.postMessage({ codec: name });
});
const codecs = createCodecs(askFor, workerData);

const JOBS = {
  /** The pixels go into memory that every thread can see, so a file is unpacked once and never copied. */
  open: async ({ bytes, limits }) => {
    const { data, width, height } = await openPicture(bytes, codecs, limits);
    const shared = new Uint8ClampedArray(new SharedArrayBuffer(data.length));
    shared.set(data);
    return { data: shared, width, height };
  },
  write: ({ pixels, output }) => writePicture(pixels, output, codecs),
  compare: ({ one, other }) => isSamePicture(one, other),
};

parentPort.on("message", async ({ kind, ...job }) => {
  if (kind === "codec") return job.module ? asked.get(job.name).resolve(job.module) : asked.get(job.name).reject(new Error(job.error));
  try {
    const result = await JOBS[kind](job);
    parentPort.postMessage({ result }, result.bytes ? [result.bytes.buffer] : []);
  } catch (error) {
    parentPort.postMessage({ error: toPlainError(error) });
  }
});
