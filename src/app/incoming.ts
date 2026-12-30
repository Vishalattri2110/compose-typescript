/** Why a request is not even looked at. */
export class Refusal extends Error {
  constructor(readonly status: 400 | 403 | 413 | 415 | 422, message: string, /** By path, when a value is wrong. */ readonly errors?: Record<string, string>) { super(message); }
}

/**
 * Another website can make the browser of a visitor send something here, along with the cookies of that visitor. Browsers say where a
 * request comes from, and a page cannot change that. Older ones only send Origin. What says neither is no browser, and has nobody's cookies.
 */
export const isFromThisSite = ({ headers }: Request, url: URL): boolean => {
  const from = headers.get("sec-fetch-site");
  if (from) return from === "same-origin" || from === "none";
  const origin = headers.get("origin");
  return origin === null || origin === url.origin;
};

/**
 * An address that begins with several slashes shows the page of the one with a single slash, but as the target of a link, a redirect, or
 * a request it means another website: "//evil.test/sign-in". So nobody gets a page under such an address. null: it is fine.
 */
export const redirectToOneSlash = (request: Request): Response | null => {
  const { pathname, search } = new URL(request.url);
  if (!pathname.startsWith("//")) return null;
  // 308 keeps the method and the form, and the target is this site.
  return new Response(null, { status: 308, headers: { Location: pathname.replace(/^\/+/, "/") + search, "Cache-Control": "no-store" } });
};

/** Reads no more than it may, also when the sender does not say how much there is. */
export const readBody = async (request: Request | Response, maxBytes: number): Promise<Blob> => {
  const tooLarge = () => new Refusal(413, "This is too large.");
  if (Number(request.headers.get("content-length") ?? 0) > maxBytes) throw tooLarge();
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  const reader = request.body?.getReader();
  for (;;) {
    const { done, value } = (await reader?.read()) ?? { done: true, value: undefined };
    if (done) return new Blob(parts);
    size += value.byteLength;
    if (size > maxBytes) {
      // Not cancelled: Node would close the connection before the answer.
      reader!.releaseLock();
      throw tooLarge();
    }
    parts.push(value as Uint8Array<ArrayBuffer>);
  }
};

/** The same for a form, with or without files. */
export const readFormData = async (request: Request, maxBytes: number): Promise<{ data: FormData; bytes: number }> => {
  const type = request.headers.get("content-type") ?? "";
  if (!/^(multipart\/form-data|application\/x-www-form-urlencoded)\b/i.test(type)) throw new Refusal(415, "Send a form.");
  const body = await readBody(request, maxBytes);
  const data = await new Response(body, { headers: { "Content-Type": type } }).formData().catch(() => { throw new Refusal(400, "This form cannot be read."); });
  return { data, bytes: body.size };
};
