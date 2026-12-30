import { ACTION_FIELD } from "../forms/sent-values.ts";
import { isFromThisSite, readFormData, Refusal } from "./incoming.ts";
import type { ActionAnswer, PageAction, PagePayload } from "../router/page.ts";

/** The form that was sent, and the action it is for. Throws a Refusal. */
export const readForm = async (
  request: Request, url: URL, actions: Record<string, PageAction>, maxBytes: (action: PageAction) => number,
): Promise<{ name: string; action: PageAction; data: FormData }> => {
  if (!isFromThisSite(request, url)) throw new Refusal(403, "This form came from another website.");
  // Its name is in the form, so the largest limit counts until that is known.
  const { data, bytes } = await readFormData(request, Math.max(...Object.values(actions).map(maxBytes)));
  const name = data.get(ACTION_FIELD);
  if (typeof name !== "string" || !Object.hasOwn(actions, name)) throw new Refusal(400, "This page has no such form.");
  if (bytes > maxBytes(actions[name])) throw new Refusal(413, "This form is too large.");
  return { name, action: actions[name], data };
};

/** Asked for by rememberPageForm(). A browser that sends a form by itself wants a page. */
export const wantsAnswer = ({ headers }: Request): boolean => (headers.get("accept") ?? "").startsWith("application/json");
export const answerOf = ({ form, redirect }: PagePayload): ActionAnswer => ({ ...(form && { errors: form.errors }), ...(redirect && { redirect }) });
