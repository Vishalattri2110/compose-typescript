import { focusedNear } from "../../host/root-of.ts";
import { isTextEntry } from "../../style/modifier/text-entry.ts";

/**
 * Safari gives a button that is clicked or tapped no focus: it goes to whatever is around it, or nowhere. A dialog that the button opens
 * then gives the focus back to the wrong place, and VoiceOver starts at the top of the page. All other browsers have done this already.
 */
export const focusPressed = (e: MouseEvent): void => {
  const button = e.currentTarget as HTMLElement;
  const active = focusedNear(button);
  // A text field that keeps the focus also keeps the keyboard of a phone. And what calls click() is not a person.
  if (!e.isTrusted || button.tabIndex < 0 || button.contains(active) || isTextEntry(active)) return;
  // Something else has the focus because a component wants it to stay there, unless the press came from a screen reader.
  if (active && active !== document.body && !active.contains(button) && e.detail > 0) return;
  button.focus({ preventScroll: true });
};
