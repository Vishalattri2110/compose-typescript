import type { PageShareImage } from "../router/page.ts";

/** Behind the address of a page, like data.json. */
export const SHARE_IMAGE_FILE = "/share-image.png";

const encoder = new TextEncoder();
/**
 * Only this server can work it out, so nobody else can think of an address that makes it draw something. The path is that of the page with its
 * language, without the folder of the site.
 */
export const signatureOf = async (path: string, key: string): Promise<string> => {
  const secret = await crypto.subtle.importKey("raw", encoder.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sum = new Uint8Array(await crypto.subtle.sign("HMAC", secret, encoder.encode(path)));
  return btoa(String.fromCharCode(...sum.subarray(0, 16))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

/** The address of a card that the server draws when somebody asks for it. While developing there is no key, and none is needed. */
export const liveShareImage = async (path: string, { width, height }: { width: number; height: number }, key: string | undefined): Promise<PageShareImage> =>
  ({ src: `${path === "/" ? "" : path}${SHARE_IMAGE_FILE}${key ? `?v=${await signatureOf(path, key)}` : ""}`, width, height });
