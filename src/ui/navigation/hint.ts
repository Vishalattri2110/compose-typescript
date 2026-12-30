import { Element, Modifier } from "../../framework.ts";

const OVER_ALL = Modifier.position("absolute", { top: 0, right: 0, bottom: 0, left: 0 }).zIndex(1);
/**
 * What browsers show when the pointer rests on a place that is only an icon. The place itself has the same words as its name, and with a
 * `title` too, screen readers would say them twice. The element around it needs a `position`.
 */
export const hint = (text: string): void => Element("span", { modifier: OVER_ALL, attrs: { title: text, "aria-hidden": "true" } });
