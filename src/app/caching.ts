import type { RequestCookies } from "./cookies.ts";

/** Nobody but the browser of this visitor may keep it, and only after asking again. Unlike no-store it allows the back/forward cache. */
const PERSONAL = "private, no-cache";

/** Shared caches would hand a page with someone's cookie to everyone. */
export const setCaching = ({ headers }: { status: number; headers: Headers }, cacheControl: string | undefined, cookies: RequestCookies): void => {
  if (cookies.hasChanges || !(headers.has("Cache-Control") || cacheControl)) headers.set("Cache-Control", PERSONAL);
  else if (!headers.has("Cache-Control")) headers.set("Cache-Control", cacheControl!);
  cookies.writeTo(headers);
};
