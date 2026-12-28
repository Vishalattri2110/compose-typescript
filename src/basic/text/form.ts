import type { Content } from "../../runtime/composer.ts";
import { DisposableEffect } from "../../runtime/effects.ts";
import { remember } from "../../runtime/remember.ts";
import { Element, type WithModifier } from "../../foundation/element.ts";
import { ACTION_FIELD } from "../../forms/sent-values.ts";
import { fieldLeft } from "./field-left.ts";
import { focusFirstError, sendForm } from "./focus-first-error.ts";

/** What Form needs from the state of a form. A FormState has all of it. */
export interface FormConnection {
  /** false when something is wrong. */
  submit: () => Promise<boolean>;
  /** Somebody is done with the field that has this name. */
  leave: (name: string) => void;
  reset: () => void;
  /** Names of the fields whose errors are shown. */
  readonly wrongPaths: readonly string[];
  /** Read aloud after sending with mistakes. */
  readonly errorSummary: string | null;
  /** The action of the page that gets this form when there is no script. See rememberPageForm(). */
  readonly action?: string;
}
export interface FormProps extends WithModifier {
  /** Leave it out when there is a `state`, which has its own. */
  onSubmit?: () => void;
  /** From rememberFormState(), or a FormState of a ViewModel. */
  state?: FormConnection;
  label?: string;
}
/**
 * A real <form>, so Enter and autofill work. When sending it leaves fields with an error, the first of them gets the
 * focus. With a `state` that does the checking and sending:
 *
 *   Form({ state: form, label: "Sign up" }, () => { ... });
 */
export const Form = (p: FormProps, content: Content): void => {
  const waiting = remember(() => ({ stop: () => {} }));
  const { state } = p;
  Element("form", {
    modifier: p.modifier,
    attrs: { novalidate: true, "aria-label": p.label, ...(state?.action && { method: "post", enctype: "multipart/form-data" }) },
    on: {
      submit: (e) => {
        e.preventDefault();
        waiting.stop();
        p.onSubmit?.();
        waiting.stop = state ? sendForm(e.currentTarget, state) : focusFirstError(e.currentTarget);
      },
      ...(state && {
        focusout: (e: FocusEvent) => {
          const name = fieldLeft(e);
          if (name) state.leave(name);
        },
        reset: (e: Event) => {
          // The browser would empty the fields without telling anybody.
          e.preventDefault();
          state.reset();
        },
      }),
    },
  }, () => {
    if (state?.action) Element("input", { attrs: { type: "hidden", name: ACTION_FIELD, value: state.action } });
    content();
  });
  DisposableEffect(waiting, () => () => waiting.stop());
};
