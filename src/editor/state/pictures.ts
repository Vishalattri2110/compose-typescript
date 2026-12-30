import type { UploadManager } from "../../files/upload-manager.ts";

/** Where a picture is after its upload. */
export interface EditorPictureAddress {
  /** With http or https, or a path on this site. */
  src: string;
  width?: number;
  height?: number;
}
/** What processImage() gives, or only a file. */
export interface EditorPreparedPicture {
  file: File;
  after?: { width: number; height: number };
}
/**
 * Pictures from the computer, from the clipboard, and from other windows. They go through a queue of createUploadManager(), which waits for a lost
 * connection and tries again:
 *
 *   const uploads = createUploadManager<{ url: string }>({ upload: (file, options) => api.addPicture(file, options) });
 *   Editor({ state, label: "Text", pictures: { uploads, address: ({ url }) => url, prepare: (file, options) => processImage(file, { ...options, resize: { maxWidth: 1600 } }) } });
 */
export interface EditorPictures<R = any> {
  uploads: UploadManager<R>;
  /** Makes an address of what the server has answered. */
  address: (result: R) => string | EditorPictureAddress;
  /** Makes a picture smaller, or takes private data out of it, before it is sent. processImage() of compose-typescript/image does both. */
  prepare?: (file: File, options: { signal: AbortSignal }) => Promise<EditorPreparedPicture>;
  /** Default: "image/png,image/jpeg,image/webp,image/gif,image/avif" */
  accept?: string;
  /** Of one file. */
  maxBytes?: number;
}
export const EDITOR_PICTURE_TYPES = "image/png,image/jpeg,image/webp,image/gif,image/avif";
