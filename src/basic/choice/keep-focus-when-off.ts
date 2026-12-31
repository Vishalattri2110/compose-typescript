import type { Attachment } from "../../host/types.ts";
import { focusedNear } from "../../host/root-of.ts";

interface Off {
  enabled: boolean;
  /** `loading` or a modifier says `aria-disabled` as well. That can begin and end at any time. */
  isSaid: boolean;
}

/**
 * A button that is switched off by its own press, such as "Send", keeps the focus. Browsers take it away from everything that is
 * disabled, and people who use the keyboard or a screen reader end up at the top of the page. So it is only said to be off until the
 * focus goes on by itself, and `emitButton` ignores presses meanwhile.
 */
const start = (element: HTMLElement, read: () => Off): (() => void) | undefined => {
  const button = element as HTMLButtonElement;
  const say = () => button.setAttribute("aria-disabled", "true");
  // The one before may have taken it away together with its own.
  if (read().isSaid) say();
  if (read().enabled || focusedNear(button) !== button) return;
  const controller = new AbortController();
  const stop = () => {
    controller.abort();
    if (!read().isSaid) button.removeAttribute("aria-disabled");
  };
  button.disabled = false;
  say();
  button.addEventListener("blur", () => {
    // Another window has the focus. When this one has it again, so does the button.
    if (focusedNear(button) === button) return;
    stop();
    button.disabled = true;
  }, { signal: controller.signal });
  return stop;
};

/**
 * Internal: for buttons that say whether they are enabled, so all others cost nothing. It starts again when something else begins or
 * ends saying that they are off.
 */
export const keepFocusWhenOff = (enabled: boolean, isSaid: boolean): Attachment<Off> =>
  ({ name: "keepFocusWhenOff", key: `${enabled} ${isSaid}`, value: { enabled, isSaid }, setup: start });
