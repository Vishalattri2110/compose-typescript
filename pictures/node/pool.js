import { Worker } from "node:worker_threads";
import { fromPlainError, PictureError } from "../core/picture-error.js";
import { loadCodec } from "./load-codec.js";

const loaded = new Map();
const codecFor = (name) => {
  if (!loaded.has(name)) loaded.set(name, loadCodec(name));
  return loaded.get(name);
};

/**
 * Threads that do one job at a time. They start when they are needed and end after a quiet period. A job that is given up ends together with its
 * thread, because nothing else can stop a codec, and the next job gets a new one.
 */
export const createPool = ({ threads, maxMemory, idleMs = 10_000 }) => {
  const all = new Set();
  const waiting = [];

  const end = (thread) => {
    clearTimeout(thread.idle);
    all.delete(thread);
    thread.worker.terminate();
  };
  const settle = (thread, act) => {
    const { job } = thread;
    if (!job) return;
    thread.job = null;
    act(job);
    next();
  };
  const fail = (thread, error) => {
    end(thread);
    settle(thread, ({ reject }) => reject(error));
  };
  const start = () => {
    // The flags of the program that starts it, such as those of a test runner, are not meant for it.
    const thread = { job: null, idle: null, worker: new Worker(new URL("./worker.js", import.meta.url), { workerData: { maxMemory }, execArgv: [] }) };
    thread.worker.on("message", ({ result, error, codec }) => {
      if (codec) return codecFor(codec).then((module) => thread.worker.postMessage({ kind: "codec", name: codec, module }), (cause) => thread.worker.postMessage({ kind: "codec", name: codec, error: String(cause) }));
      settle(thread, ({ resolve, reject }) => (error ? reject(fromPlainError(error)) : resolve(result)));
    });
    thread.worker.on("error", (cause) => fail(thread, new PictureError("memory", `The picture could not be made: ${cause?.message ?? cause}`, { cause })));
    thread.worker.on("exit", () => fail(thread, new PictureError("memory", "The picture could not be made. Its thread ended.")));
    all.add(thread);
    return thread;
  };
  const next = () => {
    while (waiting.length) {
      const thread = [...all].find(({ job }) => !job) ?? (all.size < threads ? start() : null);
      if (!thread) return;
      clearTimeout(thread.idle);
      thread.job = waiting.shift();
      thread.worker.ref();
      thread.worker.postMessage(thread.job.message);
    }
    for (const thread of all) {
      if (thread.job) continue;
      // An idle thread does not keep the program running.
      thread.worker.unref();
      clearTimeout(thread.idle);
      thread.idle = setTimeout(() => end(thread), idleMs).unref();
    }
  };

  return {
    run: async (message, signal) => {
      signal.throwIfAborted();
      const job = { message };
      const giveUp = () => {
        const thread = [...all].find((each) => each.job === job);
        if (thread) return fail(thread, signal.reason);
        waiting.splice(waiting.indexOf(job), 1);
        job.reject(signal.reason);
      };
      try {
        return await new Promise((resolve, reject) => {
          Object.assign(job, { resolve, reject });
          signal.addEventListener("abort", giveUp, { once: true });
          waiting.push(job);
          next();
        });
      } finally {
        signal.removeEventListener("abort", giveUp);
      }
    },
    close: () => { for (const thread of [...all]) fail(thread, new PictureError("busy", "No more pictures are made.")); },
  };
};
