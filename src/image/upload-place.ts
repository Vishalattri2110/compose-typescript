export type UploadPictureFormat = "avif" | "webp" | "jpeg" | "png";
export type EncodeOn = "browser" | "server" | "auto";
/**
 * Why the pictures are made there: "asked" for, the browser is "able", it cannot write the "format", has too little "memory", would need a "download"
 * that is larger than the picture, took too much "time", or "failed".
 */
export type UploadReason = "asked" | "able" | "format" | "memory" | "download" | "time" | "failed";

interface Known {
  encodeOn?: EncodeOn;
  formats: readonly UploadPictureFormat[];
  pixels: number;
  bytes: number;
  /** In GB. Only Chromium says it. */
  deviceMemory?: number;
  writesWebp: boolean;
}

/** Below that, the original is on its way sooner than the encoder would be here. */
const SMALL_FILE = 400_000;
/** Of a device that says it has little memory. */
const LARGE_PICTURE = 9_000_000;

/**
 * Where "auto" makes the pictures. Only what is certain counts: a format that not every browser can write, and a device that says it is weak. How
 * much memory is free nobody tells, so everything else is found out by trying, with a limit on time.
 */
export const uploadPlace = ({ encodeOn = "auto", formats, pixels, bytes, deviceMemory, writesWebp }: Known): { place: "browser" | "server"; reason: UploadReason } => {
  const isPossible = formats.length === 1 && formats[0] === "webp";
  if (encodeOn === "server") return { place: "server", reason: "asked" };
  if (encodeOn === "browser") {
    if (!isPossible) throw new TypeError('A browser makes only WebP. Use formats: ["webp"], or encodeOn: "server".');
    return { place: "browser", reason: "asked" };
  }
  if (encodeOn !== "auto") throw new TypeError('encodeOn has to be "browser", "server", or "auto".');
  if (!isPossible) return { place: "server", reason: "format" };
  if (deviceMemory !== undefined && deviceMemory < 4 && pixels > LARGE_PICTURE) return { place: "server", reason: "memory" };
  if (!writesWebp && bytes < SMALL_FILE) return { place: "server", reason: "download" };
  return { place: "browser", reason: "able" };
};
