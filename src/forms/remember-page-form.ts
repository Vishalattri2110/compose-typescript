import { LocalRouter, type AppRouter } from "../router/router.ts";
import type { ActionAnswer } from "../router/page.ts";
import { rememberCoroutineScope } from "../runtime/effects.ts";
import { remember } from "../runtime/remember.ts";
import { withObserver } from "../runtime/state.ts";
import { rememberSaveable } from "../saveable/remember-saveable.ts";
import type { Saver } from "../saveable/saver.ts";
import type { PageFormDefinition } from "./form-action.ts";
import type { FormOptions, SavedForm, SubmitResult } from "./form-options.ts";
import type { FormMessage } from "./form-rules.ts";
import { FormState } from "./form-state.ts";
import { withoutSecrets } from "./without-secrets.ts";
import { toFormData } from "./sent-values.ts";

export interface PageFormOptions extends Pick<FormOptions<unknown>, "showErrors" | "errorSummary"> {
  /** Shown as `form.error` when the form did not reach the server, or the server failed. Without it, the error goes to `onError` of the app. */
  failed?: FormMessage;
  /**
   * Keeps what people typed through a reload, and for when they come back with the back button, until the form was sent. Not the fields in
   * `except` of the definition, nor those with "password" in their name.
   */
  saveable?: boolean;
}
/** A FormState whose values go to an action of the page. */
export class PageForm<T, Out = T> extends FormState<T, Out> {
  /** @internal What is left to do once the form counts as sent. */
  afterwards: (() => void) | null = null;
  /** @internal The server has it, so nothing of it is worth keeping. */
  isDone = false;
  constructor(options: FormOptions<T, Out>, /** Its name in `actions`. */ readonly action: string) { super(options); }

  override async submit(): Promise<boolean> {
    this.afterwards = null;
    const isSent = await super.submit();
    if (isSent) (this.afterwards as (() => void) | null)?.();
    return isSent;
  }
}

const post = async (action: string, values: unknown, signal: AbortSignal): Promise<ActionAnswer> => {
  // With the origin in front, because a path such as "//evil.test" alone would be another website.
  const response = await fetch(location.origin + location.pathname + location.search, { method: "POST", body: toFormData(action, values), headers: { Accept: "application/json" }, signal });
  const isAnswer = response.headers.get("content-type")?.includes("json") && (response.ok || response.status === 422);
  if (!isAnswer) throw new Error(`The server did not take the form (HTTP ${response.status}).`);
  return (await response.json()) as ActionAnswer;
};

/**
 * A form that is sent to an action of this page. With JavaScript the page stays, and errors appear at the fields. Without it, or before
 * it has arrived, the browser sends the form by itself, and the page comes back with the errors and with what was typed.
 *
 *   const form = rememberPageForm("send", contact);
 *   Form({ state: form, label: "Contact" }, () => {
 *     TextField({ label: "Email", type: "email", ...form.field("email") });
 *     Button({ type: "submit", loading: form.isSubmitting }, () => Text("Send"));
 *   });
 *
 * After the action, load() of the page runs again and the form begins anew, unless the action has called redirect().
 */
export const rememberPageForm = <T, Out = T>(action: string, definition: PageFormDefinition<T, Out>, options: PageFormOptions = {}): PageForm<T, Out> => {
  const router = LocalRouter.current as AppRouter;
  const scope = rememberCoroutineScope();
  const latest = remember(() => ({ definition, options }));
  Object.assign(latest, { definition, options });
  const { initial, rules, schema } = definition;

  const saver: Saver<PageForm<T, Out>, SavedForm<any>> = {
    save: (form) => {
      if (!options.saveable || form.isDone) return undefined;
      const { values, touched } = form.save();
      return { values: withoutSecrets(values, initial, new Set<string>(definition.except)), touched };
    },
    restore: (saved) => (options.saveable ? new PageForm<T, Out>({ initial, scope }, action).load(saved) : undefined),
  };
  const form = rememberSaveable(action, () => {
    const made: PageForm<T, Out> = new PageForm<T, Out>({
      initial, scope,
      onSubmit: async (_, { signal }): Promise<SubmitResult | undefined> => {
        try {
          return await sendTo(router, made, () => latest.definition.initial, signal);
        } catch (error) {
          if (signal.aborted || latest.options.failed === undefined) throw error;
          return { errors: { "": latest.options.failed } };
        }
      },
    }, action);
    const posted = withObserver(null, () => router.match.form);
    if (posted?.action === action) {
      made.load({ values: posted.values as T, touched: [] });
      made.setErrors(posted.errors);
    }
    return made;
  }, { saver });
  form.updateOptions({ rules, schema, showErrors: options.showErrors, errorSummary: options.errorSummary });
  return form;
};

const sendTo = async <T, Out>(router: AppRouter, form: PageForm<T, Out>, initial: () => T, signal: AbortSignal): Promise<SubmitResult | undefined> => {
  const answer = await post(form.action, form.values, signal);
  if (signal.aborted) return undefined;
  if (answer.errors) return { errors: answer.errors };
  // Nothing is unsaved anymore, so nobody has to ask before the page changes.
  form.markSaved();
  form.isDone = Boolean(answer.redirect);
  await router.showResult(answer.redirect);
  if (!answer.redirect && !signal.aborted) form.afterwards = () => form.reset(initial());
  return undefined;
};
