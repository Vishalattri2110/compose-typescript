import type { PageAction, PostedForm, ServerLoadContext } from "../router/page.ts";
import type { FormOptions, SubmitResult } from "./form-options.ts";
import { segmentsOf, type FieldPath } from "./form-path.ts";
import { FormState } from "./form-state.ts";
import { readSentValues } from "./sent-values.ts";

/** What a form of a page is about. The page and its action share it, so both check the same. */
export interface PageFormDefinition<T, Out = T> extends Pick<FormOptions<T, Out>, "initial" | "rules" | "schema"> {
  /**
   * Fields that never go back to the browser when something was wrong, because they are part of its HTML then. Those with "password" in
   * their name never do.
   */
  except?: readonly FieldPath<NoInfer<T>>[];
  /** The largest form that is taken, with its files. Default: 1 MB */
  maxBytes?: number;
}
export type ActionHandler<Out> = (values: Out, context: ServerLoadContext) => SubmitResult | undefined | void | Promise<SubmitResult | undefined | void>;

const MAX_BYTES = 1_000_000;

/** Without what must not be in HTML: secrets, and files, which would not fit into it either. */
const shown = (values: unknown, initial: unknown, except: ReadonlySet<string>, path = ""): unknown => {
  if (path && (except.has(path) || /password/i.test(segmentsOf(path).at(-1)!))) return initial ?? (typeof values === "string" ? "" : null);
  if (values instanceof Blob) return null;
  if (typeof values === "number" && Number.isNaN(values)) return null;
  const inside = (name: string, value: unknown, like: unknown) => shown(value, like, except, path ? `${path}.${name}` : name);
  if (Array.isArray(values)) return values.map((value, i) => inside(String(i), value, undefined));
  if (typeof values !== "object" || values === null) return values;
  return Object.fromEntries(Object.entries(values).map(([name, value]) => [name, inside(name, value, (initial as Record<string, unknown> | undefined)?.[name])]));
};

/**
 * What the server does with a form of a page. Only for pages with `rendering = "server"`, in an export with the name `actions`, which never
 * gets into the browser:
 *
 *   const contact = { initial: { email: "", text: "" }, rules: { email: Rules.email("This is not an email address.") } };
 *
 *   export const actions = {
 *     send: formAction(contact, async (values) => {
 *       await mail.send(values);
 *       redirect("/contact/thanks");
 *     }),
 *   };
 *
 * Everything is checked again here, so `values` are what `contact` says, whoever sent them. Give back `{ errors: { email: "..." } }` for
 * what only the server knows. For messages in the language of the page, pass a function: `formAction(({ locale }) => contact(locale), ...)`.
 */
export const formAction = <T, Out = T>(
  definition: PageFormDefinition<T, Out> | ((context: Pick<ServerLoadContext, "locale" | "params">) => PageFormDefinition<T, Out>), handler: ActionHandler<Out>,
): PageAction => {
  const describe = typeof definition === "function" ? definition : () => definition;
  return {
    maxBytes: (context) => describe(context).maxBytes ?? MAX_BYTES,
    run: async (data, context): Promise<Omit<PostedForm, "action"> | null> => {
      const { initial, rules, schema, except = [] } = describe(context);
      let failure: { error: unknown } | null = null;
      const form = new FormState<T, Out>({
        initial: readSentValues(data, initial), rules, schema,
        onSubmit: async (values) => {
          try {
            return (await handler(values, context)) ?? undefined;
          } catch (error) {
            // Also redirect() and notFound(), which the caller knows about.
            failure = { error };
            return undefined;
          }
        },
      });
      const isTaken = await form.submit();
      if (failure) throw (failure as { error: unknown }).error;
      if (isTaken) return null;
      return { values: shown(form.values, initial, new Set<string>(except)), errors: { ...form.errors, ...(form.error && { "": form.error }) } };
    },
  };
};
