/// <reference path="./webp-encoder.d.ts" />
import { canEncode } from "./format-support";
import { ImageError } from "./image-error";
import { processImage } from "./process-image";
import { readImageInfo } from "./read-image-info";
import type { ProcessImageHooks, ProcessImageOptions } from "./types";
import { uploadPlace, type EncodeOn, type UploadPictureFormat, type UploadReason } from "./upload-place";

/** The same object is for `receive()` on the server, so both sides make the same pictures. */
export interface UploadPictureOptions {
  /** Those above the width of the original are left out. Default: only the width of the original */
  widths?: readonly number[];
  /** Default: `["webp"]`, the only one that every browser can make */
  formats?: readonly UploadPictureFormat[];
  /** 1 to 100, one for all formats or one for each. Default for WebP: 80 */
  quality?: number | Partial<Record<UploadPictureFormat, number>>;
  /** "auto" tries the browser, and sends the original when that cannot do it or takes too long. Default: "auto" */
  encodeOn?: EncodeOn;
}
export interface UploadPictures {
  /** What to send: one file for each width, or the original. */
  files: File[];
  madeIn: "browser" | "server";
  reason: UploadReason;
}
/** `timeoutMillis`: how long the browser may take before "auto" sends the original. Default: 10 s */
export type UploadPictureHooks = ProcessImageHooks & { timeoutMillis?: number };

const QUALITY = 80;
/** The server opens those. */
const READABLE = new Set(["jpeg", "png", "webp"]);

interface Tools {
  process: (file: Blob, options: ProcessImageOptions & ProcessImageHooks) => Promise<{ file: File }>;
  writesWebp: () => Promise<boolean>;
  encodeWebp: (picture: Blob, quality: number, signal?: AbortSignal) => Promise<Blob>;
}

export const createPicturesForUpload = ({ process, writesWebp, encodeWebp }: Tools) =>
  async (file: File, options: UploadPictureOptions = {}, { signal, onProgress, timeoutMillis = 10_000 }: UploadPictureHooks = {}): Promise<UploadPictures> => {
    const { widths, formats = ["webp"], quality: given, encodeOn } = options;
    if (widths && !(widths.length && widths.every((width) => Number.isInteger(width) && width > 0))) throw new TypeError("widths has to be a list of whole numbers above 0.");
    const quality = (typeof given === "number" ? given : given?.webp) ?? QUALITY;
    if (!(quality >= 1 && quality <= 100)) throw new TypeError("quality has to be a number from 1 to 100.");
    const info = await readImageInfo(file);
    if (!info) throw new ImageError("unsupported");
    const isNative = await writesWebp();
    const { place, reason } = uploadPlace({ encodeOn, formats, pixels: info.width * info.height, bytes: file.size, deviceMemory: (navigator as { deviceMemory?: number }).deviceMemory, writesWebp: isNative });
    const original = (why: UploadReason): UploadPictures => ({ files: [file], madeIn: "server", reason: why });
    if (place === "server") return original(reason);

    const limit = AbortSignal.timeout(timeoutMillis);
    const either = signal ? AbortSignal.any([signal, limit]) : limit;
    const sizes = [...new Set((widths ?? [info.width]).map((width) => Math.min(width, info.width)))].sort((a, b) => a - b);
    try {
      const files: File[] = [];
      for (const [i, width] of sizes.entries()) {
        either.throwIfAborted();
        const { file: made } = await process(file, {
          resize: { maxWidth: width }, format: isNative ? "webp" : "png", quality: quality / 100, signal: either, onProgress: onProgress && ((part) => onProgress((i + part) / sizes.length)),
        });
        const picture = isNative ? made : await encodeWebp(made, quality, either);
        if (picture.type !== "image/webp") throw new ImageError("encode");
        files.push(new File([picture], `${width}.webp`, { type: "image/webp" }));
      }
      return { files, madeIn: "browser", reason };
    } catch (error) {
      signal?.throwIfAborted();
      if (encodeOn === "browser" || !READABLE.has(info.type)) throw error;
      return original(limit.aborted ? "time" : "failed");
    }
  };

/**
 * What to send for a picture that somebody chose: smaller ones made in this browser, or the original for the server, as `encodeOn` says.
 *
 *   const { files } = await picturesForUpload(photo, avatarPictures);
 *   for (const file of files) form.append("photo", file);
 *
 * On the server, `receive()` of the package compose-typescript-pictures takes either, with the same options. A browser that cannot write WebP
 * fetches an encoder from that package, about 120 kB, and only then.
 */
export const picturesForUpload = createPicturesForUpload({
  process: processImage, writesWebp: () => canEncode("webp"),
  encodeWebp: async (...given) => (await import("virtual:compose-typescript/webp-encoder")).encodeWebp(...given),
});
