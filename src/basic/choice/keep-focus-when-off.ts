import { focusedNear } from "../../host/root-of.ts";
import { Modifier, type ModifierChain } from "../../style/modifier.ts";

/**
 * A button that is switched off by its own press, such as "Send", keeps the focus. Browsers take it away from everything that is
 * disabled, and people who use the keyboard or a screen reader end up at the top of the page. So it is only said to be off until the
 * focus goes on by itself, and `emitButton` ignores presses meanwhile.
 */
const start = (element: HTMLElement, isEnabled: () => boolean): (() => void) | undefined => {
  const button = element as HTMLButtonElement;
  if (isEnabled() || focusedNear(button) !== button) return;
  // While it is loading, that is said already.
  const isSaid = button.getAttribute("aria-disabled") === "true";
  const controller = new AbortController();
  const stop = () => {
    controller.abort();
    if (!isSaid) button.removeAttribute("aria-disabled");
  };
  button.disabled = false;
  if (!isSaid) button.setAttribute("aria-disabled", "true");
  button.addEventListener("blur", () => {
    // Another window has the focus. When this one has it again, so does the button.
    if (focusedNear(button) === button) return;
    stop();
    button.disabled = true;
  }, { signal: controller.signal });
  return stop;
};

/** Internal: for buttons that say whether they are enabled, so all others cost nothing. */
export const keepFocusWhenOff = (enabled: boolean): ModifierChain => Modifier.attach({ name: "keepFocusWhenOff", key: enabled, value: enabled, setup: (el, read) => start(el, read) });
