import { ACTION_FIELD } from "../forms/sent-values.ts";
import type { ActionAnswer, PageAction, PagePayload } from "../router/page.ts";

/** Why a request is not even looked at. */
export class Refusal extends Error {
  constructor(readonly status: 400 | 403 | 413 | 415, message: string) { super(message); }
}

/**
 * Another website can make the browser of a visitor send a form here, along with the cookies of that visitor. Browsers say where a request
 * comes from, and a page cannot change that. Older ones only send Origin. What says neither is no browser, and has nobody's cookies.
 */
export const isFromThisSite = ({ headers }: Request, url: URL): boolean => {
  const from = headers.get("sec-fetch-site");
  if (from) return from === "same-origin" || from === "none";
  const origin = headers.get("origin");
  return origin === null || origin === url.origin;
};

/** Reads no more than it may, also when the sender does not say how much there is. */
const readBody = async (request: Request, maxBytes: number): Promise<Blob> => {
  const tooLarge = () => new Refusal(413, "This form is too large.");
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

/** The form that was sent, and the action it is for. Throws a Refusal. */
export const readForm = async (
  request: Request, url: URL, actions: Record<string, PageAction>, maxBytes: (action: PageAction) => number,
): Promise<{ name: string; action: PageAction; data: FormData }> => {
  if (!isFromThisSite(request, url)) throw new Refusal(403, "This form came from another website.");
  const type = request.headers.get("content-type") ?? "";
  if (!/^(multipart\/form-data|application\/x-www-form-urlencoded)\b/i.test(type)) throw new Refusal(415, "Send a form.");
  // Its name is in the form, so the largest limit counts until that is known.
  const body = await readBody(request, Math.max(...Object.values(actions).map(maxBytes)));
  const data = await new Response(body, { headers: { "Content-Type": type } }).formData().catch(() => { throw new Refusal(400, "This form cannot be read."); });
  const name = data.get(ACTION_FIELD);
  if (typeof name !== "string" || !Object.hasOwn(actions, name)) throw new Refusal(400, "This page has no such form.");
  if (body.size > maxBytes(actions[name])) throw new Refusal(413, "This form is too large.");
  return { name, action: actions[name], data };
};

/** Asked for by rememberPageForm(). A browser that sends a form by itself wants a page. */
export const wantsAnswer = ({ headers }: Request): boolean => (headers.get("accept") ?? "").startsWith("application/json");
export const answerOf = ({ form, redirect }: PagePayload): ActionAnswer => ({ ...(form && { errors: form.errors }), ...(redirect && { redirect }) });
