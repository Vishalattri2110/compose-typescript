/**
 * The program as a part of an address, behind the "#". Browsers keep that part to themselves, so no server ever sees it.
 * `#code=1...` is packed, and `#code=0...` is plain, for browsers that cannot pack.
 */
const NAME = "#code=";
/** In characters. Far more than fits on a screen, and little enough to read, compile, and unpack at once. */
export const MAX_CODE = 60_000;
/** Longer addresses are cut off by some mail and chat programs. */
export const LONG_LINK = 8000;

const TOO_LONG = "The program in this link is too long for the playground.";
const BROKEN = "This link is broken: its program cannot be read. Maybe the end of the address is missing.";

const toText = (bytes: Uint8Array): string => btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join("")).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
const toBytes = (text: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), (char) => char.charCodeAt(0));
const through = (bytes: Uint8Array<ArrayBuffer>, step: CompressionStream | DecompressionStream) => new Blob([bytes]).stream().pipeThrough(step);

export const writeCode = async (code: string): Promise<string> => {
  const bytes = new TextEncoder().encode(code);
  if (typeof CompressionStream === "undefined") return `${NAME}0${toText(bytes)}`;
  const packed = await new Response(through(bytes, new CompressionStream("deflate-raw"))).arrayBuffer();
  return `${NAME}1${toText(new Uint8Array(packed))}`;
};

/** A few bytes can unpack to gigabytes, so this counts while it reads. */
const unpack = async (bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer> | null> => {
  const reader = through(bytes, new DecompressionStream("deflate-raw")).getReader();
  const parts: Uint8Array<ArrayBuffer>[] = [];
  for (let size = 0; ;) {
    const { done, value } = await reader.read();
    if (done) return new Uint8Array(await new Blob(parts).arrayBuffer());
    // A character has up to three bytes.
    if ((size += value.length) > MAX_CODE * 3) {
      void reader.cancel();
      return null;
    }
    parts.push(value);
  }
};

export type CodeInLink = { code: string; problem?: undefined } | { code?: undefined; problem: string };

/** null when there is no program in this part of an address. */
export const readCode = async (hash: string): Promise<CodeInLink | null> => {
  if (!hash.startsWith(NAME)) return null;
  const [version, text] = [hash[NAME.length], hash.slice(NAME.length + 1)];
  if (text.length > MAX_CODE * 4) return { problem: TOO_LONG };
  if (version === "1" && typeof DecompressionStream === "undefined") return { problem: "This browser is too old to read the program in this link." };
  try {
    const bytes = version === "1" ? await unpack(toBytes(text)) : version === "0" ? toBytes(text) : new Uint8Array();
    if (!bytes) return { problem: TOO_LONG };
    const code = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    if (code.length > MAX_CODE) return { problem: TOO_LONG };
    return code.trim() ? { code } : { problem: BROKEN };
  } catch {
    return { problem: BROKEN };
  }
};
