const PAGE = 65_536;
const FIRST = 16_777_216;

/**
 * Starts one of the files in ../codecs. They are plain Wasm without any JavaScript of their own: see codecs/README.md. The memory is made here, so
 * `maxMemory` holds whatever a file says about its size, and nothing in a file can reach anything else.
 */
export const startCodec = (module, maxMemory) => {
  const memory = new WebAssembly.Memory({ initial: FIRST / PAGE, maximum: Math.max(FIRST, Math.floor(maxMemory)) / PAGE | 0 });
  const stop = () => { throw new Error("it stopped"); };
  const wanted = {};
  for (const { module: from, name, kind } of WebAssembly.Module.imports(module)) {
    (wanted[from] ??= {})[name] = kind === "memory" ? memory : /exit|abort/.test(name) ? stop : () => 0;
  }
  const { exports } = new WebAssembly.Instance(module, wanted);
  exports._initialize?.();

  const run = (bytes, work) => {
    const at = exports.take(bytes.length);
    if (!at) throw new Error("there is not enough memory");
    new Uint8Array(memory.buffer).set(bytes, at);
    const code = work(at);
    if (code) throw new Error(`code ${code}`);
    const data = new Uint8ClampedArray(memory.buffer, exports.data(), exports.size()).slice();
    const result = { data, width: exports.width(), height: exports.height() };
    exports.give(at);
    exports.give(exports.data());
    return result;
  };
  return {
    read: (bytes, { maxPixels }) => run(bytes, (at) => exports.read_picture(at, bytes.length, maxPixels)),
    write: ({ data, width, height }, { quality }) => {
      const pixels = new Uint8Array(data.buffer, data.byteOffset, width * height * 4);
      return new Uint8Array(run(pixels, (at) => exports.write_picture(at, width, height, quality)).data.buffer);
    },
  };
};
