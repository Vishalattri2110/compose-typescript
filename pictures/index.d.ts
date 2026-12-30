export type PictureFormat = "avif" | "webp" | "jpeg" | "png";
/** The same for a build, a server, and picturesForUpload() of compose-typescript, which looks at the same options in the browser. */
export interface MakeOptions {
  /** Only for picturesForUpload(). A server makes whatever is missing. */
  encodeOn?: "browser" | "server" | "auto";
  /** Those above the width of the original are left out. Default: only the width of the original */
  widths?: readonly number[];
  /** Default: `["webp"]`, the only one that every browser can make */
  formats?: readonly PictureFormat[];
  /** 1 to 100, one for all formats or one for each. Default: `{ avif: 60, webp: 80, jpeg: 80 }` */
  quality?: number | Partial<Record<PictureFormat, number>>;
}
export interface MadePicture {
  width: number;
  height: number;
  format: PictureFormat;
  /** "image/webp" */
  type: string;
  bytes: Uint8Array;
}
export interface ReceivedPicture extends MadePicture { madeIn: "browser" | "server" }

export interface PictureLimits {
  /** Of the file. Default: 20 MB */
  maxBytes?: number;
  /** Of the unpacked picture, which takes 4 bytes for each. Default: 40 million */
  maxPixels?: number;
  /** Default: 16383, the most that a WebP can have */
  maxSide?: number;
}
export interface ServerLimits extends PictureLimits {
  /** Threads for all pictures together. Default: one less than the computer has cores */
  threads?: number;
  /** Pictures that are open at the same time. Default: 2 */
  atOnce?: number;
  /** Pictures that wait. More than that are refused with the kind "busy". Default: 20 */
  maxWaiting?: number;
  /** For one picture, waiting included. Default: 30 s */
  timeoutMillis?: number;
  /** Of one codec, whatever a file says about itself. Default: 1 GB */
  maxMemory?: number;
}
export interface Pictures {
  /** Every size in every format, from the smallest to the largest. */
  make(file: Blob | Uint8Array, options?: MakeOptions, more?: { signal?: AbortSignal }): Promise<MadePicture[]>;
  /** The files of an upload, whether the browser has made them already or sent the original. Nothing about them is believed. Only on a server. */
  receive(files: readonly (Blob | Uint8Array)[], options?: MakeOptions, more?: { signal?: AbortSignal }): Promise<ReceivedPicture[]>;
  close(): void;
}
type Codec = WebAssembly.Module | (() => Promise<WebAssembly.Module | { default: WebAssembly.Module }>);
/** `codecs` only for "compose-typescript-pictures/single", for hosts without threads. A build with `deployTo: "cloudflare"` passes them by itself. */
export declare const createPictures: (limits?: ServerLimits & { codecs?: Record<string, Codec> }) => Pictures;

/** "type" cannot be read here, "broken", "size" more than allowed, "time" took too long, "memory", "busy" too many are waiting. */
export declare class PictureError extends Error {
  readonly kind: "type" | "broken" | "size" | "time" | "memory" | "busy";
}

/** From "compose-typescript-pictures/vite": `composeTs({ pictures: picturesForBuild() })` */
export declare const picturesForBuild: (options?: { widths?: number[]; formats?: ("avif" | "webp")[]; quality?: MakeOptions["quality"]; threads?: number }) => {
  encode: (picture: { content: Uint8Array; file: string; width: number; height: number; format: PictureFormat }) => Promise<Uint8Array>;
  widths?: number[];
  formats?: ("avif" | "webp")[];
};
