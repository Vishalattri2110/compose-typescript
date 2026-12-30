/** Unpacks no more than was announced, so a small file cannot fill the memory. Works in browsers, Node, Bun, and Workers. */
export const unpack = async (parts, limit) => {
  const reader = new Blob(parts).stream().pipeThrough(new DecompressionStream("deflate")).getReader();
  const out = new Uint8Array(limit);
  let at = 0;
  try {
    while (at < limit) {
      const { done, value } = await reader.read();
      if (done) break;
      out.set(value.subarray(0, limit - at), at);
      at += value.length;
    }
  } finally {
    // What comes after it is not read.
    reader.cancel().catch(() => {});
  }
  return out.subarray(0, Math.min(at, limit));
};

export const pack = async (bytes) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
