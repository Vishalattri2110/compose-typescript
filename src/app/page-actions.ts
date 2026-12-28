import { ACTION_FIELD } from "../forms/sent-values.ts";
import { isFromThisSite, readBody, Refusal } from "./incoming.ts";
import type { ActionAnswer, PageAction, PagePayload } from "../router/page.ts";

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
