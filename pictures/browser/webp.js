/**
 * Writes a picture as WebP in a browser whose canvas cannot do it, which is Safari. `quality` goes from 1 to 100. picturesForUpload() of
 * compose-typescript asks for it, so apps have no need to.
 */
export const encodeWebp = (picture, quality, signal) => new Promise((resolve, reject) => {
  signal?.throwIfAborted();
  const worker = new Worker(new URL("./webp-worker.js", import.meta.url), { type: "module" });
  const end = (act, value) => {
    signal?.removeEventListener("abort", stop);
    // A new one for every picture gives all of its memory back.
    worker.terminate();
    act(value);
  };
  const stop = () => end(reject, signal.reason);
  signal?.addEventListener("abort", stop, { once: true });
  worker.onmessage = ({ data: { blob, error } }) => (blob ? end(resolve, blob) : end(reject, new Error(error)));
  worker.onerror = (event) => {
    event.preventDefault();
    end(reject, new Error("The encoder for WebP could not be started."));
  };
  worker.postMessage({ picture, quality });
});
