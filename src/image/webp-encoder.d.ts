/** The Vite plugin finds it in the package compose-typescript-pictures, or says how to install that. */
declare module "virtual:compose-typescript/webp-encoder" {
  /** `quality`: 1 to 100 */
  export const encodeWebp: (picture: Blob, quality: number, signal?: AbortSignal) => Promise<Blob>;
}
