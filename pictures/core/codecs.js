import { PictureError } from "./picture-error.js";
import { startCodec } from "./start-codec.js";

/**
 * `load(name)` gives a WebAssembly.Module, from a file, an address, or a Worker of Cloudflare, for "jpeg-read", "jpeg-write", "webp-read", "webp-write", and
 * "avif-write". Each is only asked for when a picture needs it. `maxMemory` holds for each of them.
 */
export const createCodecs = (load, { maxMemory = 1_073_741_824 } = {}) => {
  const modules = new Map();
  const ready = new Map();
  const moduleOf = (name) => {
    if (!modules.has(name)) modules.set(name, Promise.resolve(load(name)).catch((cause) => {
      modules.delete(name);
      throw cause instanceof PictureError ? cause : new PictureError("memory", `The codec ${name} could not be loaded: ${cause?.message ?? cause}`, { cause });
    }));
    return modules.get(name);
  };
  const run = async (name, work) => {
    const module = await moduleOf(name);
    // One that failed may have a broken memory, and is never used again.
    const codec = ready.get(name) ?? startCodec(module, maxMemory);
    ready.delete(name);
    let result;
    try {
      result = work(codec);
    } catch (cause) {
      const [format, isRead] = [name.split("-")[0], name.endsWith("-read")];
      throw new PictureError(isRead ? "broken" : "memory", isRead ? "The picture cannot be unpacked. It is broken, or it needs too much memory." : `The picture could not be written as ${format}: ${cause?.message ?? cause}`, { cause });
    }
    ready.set(name, codec);
    return result;
  };
  return {
    read: (format, bytes, options) => run(`${format}-read`, (codec) => codec.read(bytes, options)),
    write: (format, pixels, options) => run(`${format}-write`, (codec) => codec.write(pixels, options)),
  };
};
