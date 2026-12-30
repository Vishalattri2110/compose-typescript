import { Element, type WithModifier } from "../../foundation/element.ts";
import type { Content } from "../../runtime/composer.ts";
import { Modifier } from "../../style/modifier.ts";
import { focusGroup } from "../../style/modifier/focus.ts";

export interface BasicToolbarProps extends WithModifier {
  /** Its name for screen readers. */
  label: string;
}
/** Buttons in a row that are one stop for Tab. The arrow keys, Home, and End move between them. */
export const BasicToolbar = (p: BasicToolbarProps, content: Content): void => {
  // A press with the mouse or a finger leaves the cursor in the text, and the keyboard of a phone open.
  const keep = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest("input,textarea,select")) e.preventDefault(); };
  Element("div", { modifier: Modifier.semantics({ role: "toolbar", label: p.label }).attr("aria-orientation", "horizontal").then(focusGroup({ orientation: "horizontal", wrap: false })).then(p.modifier), on: { mousedown: keep } }, content);
};
