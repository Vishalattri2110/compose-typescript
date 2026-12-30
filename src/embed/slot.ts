import { Element, splitArgs } from "../foundation/element.ts";
import type { Content } from "../runtime/composer.ts";

export interface SlotProps {
  /** For what the page marks with `slot="..."`. Without a name it is everything else. */
  name?: string;
}

interface SlotWidget {
  (props: SlotProps, placeholder?: Content): void;
  (placeholder?: Content): void;
}

/**
 * The place where the page's own content appears that is written inside the element. It stays part of the page: the page styles it, and it
 * is never read as HTML here. `placeholder` shows while there is none.
 *
 *   <opening-hours><p>Closed on holidays.</p></opening-hours>
 */
export const Slot: SlotWidget = (a: SlotProps | Content = {}, b?: Content): void => {
  const [{ name }, placeholder] = splitArgs(a, b);
  Element("slot", { attrs: { name } }, placeholder);
};
