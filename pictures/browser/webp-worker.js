import { startCodec } from "../core/start-codec.js";

const MOST_MEMORY = 536_870_912;

const pixelsOf = async (picture) => {
  const bitmap = await createImageBitmap(picture);
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const context = canvas.getContext("2d");
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  return context.getImageData(0, 0, canvas.width, canvas.height);
};
const load = async () => {
  const answer = await fetch(new URL("../codecs/webp-write.wasm", import.meta.url));
  if (!answer.ok) throw new Error(`The encoder for WebP could not be fetched (${answer.status}).`);
  return WebAssembly.compile(await answer.arrayBuffer());
};

addEventListener("message", async ({ data: { picture, quality } }) => {
  try {
    const [pixels, module] = await Promise.all([pixelsOf(picture), load()]);
    postMessage({ blob: new Blob([startCodec(module, MOST_MEMORY).write(pixels, { quality })], { type: "image/webp" }) });
  } catch (error) {
    postMessage({ error: String(error?.message ?? error) });
  }
});
