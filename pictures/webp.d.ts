/** Writes a picture as WebP in a browser whose canvas cannot do it. `quality`: 1 to 100 */
export declare const encodeWebp: (picture: Blob, quality: number, signal?: AbortSignal) => Promise<Blob>;
