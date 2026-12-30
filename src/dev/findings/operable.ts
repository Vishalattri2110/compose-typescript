/** What a screen reader cannot name, and what the keyboard cannot reach. */
import type { Group } from "../../runtime/composer.ts";
import { makerOf } from "../../runtime/failures.ts";
import { callsTo } from "./app-places.ts";
import type { Rule, Spotted } from "./page-audit.ts";

const FIELDS = 'input:not([type="hidden"], [type="submit"], [type="button"], [type="reset"], [type="image"]), select, textarea, [role="textbox"], [role="combobox"], [role="searchbox"], [role="spinbutton"], [role="slider"], [role="switch"], [role="checkbox"]';
const PRESSABLE = 'button, a[href], [role="button"], [role="link"], [role="tab"], [role="menuitem"]';
const isHidden = (element: Element): boolean =>
  element.closest('[aria-hidden="true"], [hidden], [inert]') !== null || !element.getClientRects().length || /hidden|collapse/.test(getComputedStyle(element).visibility);

const textIn = (element: Element): string => {
  if (element.getAttribute("aria-hidden") === "true") return "";
  const own = element.getAttribute("aria-label") ?? element.getAttribute("alt") ?? (element.localName === "title" ? element.textContent : null);
  return own ?? [...element.childNodes].map((child) => (child instanceof Element ? textIn(child) : (child.textContent ?? ""))).join(" ");
};
/** These say what is written in them, like a button. The other fields only have what is in them. */
const NAMED_BY_CONTENT = '[role="switch"], [role="checkbox"]';
/** Good enough to tell whether there is any name. Browsers know the exact one and do not say. */
const hasName = (element: Element): boolean => {
  const byId = (element.getAttribute("aria-labelledby") ?? "").split(/\s+/).filter(Boolean).map((id) => (element.getRootNode() as Document).getElementById(id)?.textContent ?? "");
  const labels = [...((element as HTMLInputElement).labels ?? [])].map(textIn);
  const isEmpty = element.matches(FIELDS) && !element.matches(NAMED_BY_CONTENT);
  return [element.getAttribute("aria-label"), element.getAttribute("title"), element.getAttribute("placeholder"), ...byId, ...labels, isEmpty ? "" : textIn(element)].some((text) => text?.trim());
};

export const findNameless: Rule = ({ elements }) =>
  elements.flatMap((element): Spotted[] => {
    const isField = element.matches(FIELDS);
    if ((!isField && !element.matches(PRESSABLE)) || hasName(element) || isHidden(element)) return [];
    const [one, many] = isField ? ["A field has", "fields have"] : element.matches("a, [role=link]") ? ["A link has", "links have"] : ["A button has", "buttons have"];
    return [{
      rule: isField ? "field-name" : "button-name", kind: "access", element,
      words: ({ name, inside }, count) => `${count === 1 ? one : `${count} ${many}`} no name (${name}${inside ? ` in ${inside}` : ""}). A screen reader only says what kind of thing it is.`,
      advice: isField ? "Give it a label. When there is no room for one, use aria-label." : "Give it a text, or say what it does with aria-label.",
    }];
  });

/** Composables that only put things in their place. What is clicked there was made clickable by whoever called them. */
const PLAIN = new Set(["Element", "Column", "Row", "Box", "Grid", "FlowRow", "FlowColumn", "Text"]);
const INTERACTIVE = `${FIELDS}, ${PRESSABLE}, label, summary, option, video, audio, dialog, [role], [tabindex], [contenteditable]`;
const hasClick = (element: Element, g: Group): boolean => {
  const meta = (g.root.host as unknown as { meta?: WeakMap<Element, { handlers: Record<string, unknown> }> }).meta?.get(element);
  return Boolean(meta?.handlers.click);
};

export const findOddClicks: Rule = ({ elements }) =>
  elements.flatMap((element): Spotted[] => {
    const g = makerOf(element);
    if (!g || !hasClick(element, g) || element.matches(INTERACTIVE)) return [];
    // A click next to the button is a shortcut for the one on the button.
    if (element.querySelector(`${FIELDS}, ${PRESSABLE}`) || isHidden(element)) return [];
    const calls = callsTo(g);
    if (!calls.length || !PLAIN.has(calls[0].name)) return [];
    return [{
      rule: "odd-click", kind: "access", element,
      words: ({ name, inside }, count) => `${count === 1 ? "Something can" : `${count} things can`} be clicked, but ${count === 1 ? "is no button" : "are no buttons"} (${name}${inside ? ` in ${inside}` : ""}). Keyboards and screen readers do not get there.`,
      advice: "Use a button, or Modifier.clickable(), which also takes care of the keys and the role.",
    }];
  });
