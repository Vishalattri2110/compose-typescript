import { earlyEvents, stopEarlyEvents } from "./early-events.ts";
import { followState } from "./field-value.ts";
import type { HostProps } from "./types.ts";

type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
type PropsOf = (el: Element) => HostProps | undefined;

const isTickable = (el: Element): el is HTMLInputElement => /^(checkbox|radio)$/.test((el as HTMLInputElement).type);
const isSelect = (el: Element): el is HTMLSelectElement => el.localName === "select";
const isText = (el: Element): boolean => !isTickable(el) && !isSelect(el) && !/^(file|range|color)$/.test((el as HTMLInputElement).type);

/** Browsers clean what the HTML says: a slider that begins at 150 of 100 has 100. Nobody has changed that. */
const cleanedValue = (el: HTMLInputElement): string => {
  const same = document.createElement("input");
  for (const name of ["type", "min", "max", "step", "value"]) if (el.hasAttribute(name)) same.setAttribute(name, el.getAttribute(name)!);
  return same.value;
};
const isOff = (option: HTMLOptionElement): boolean => option.disabled || Boolean((option.parentElement as HTMLOptGroupElement).disabled);
const isSelectChanged = (el: HTMLSelectElement): boolean => {
  const options = [...el.options];
  if (el.multiple) return options.some((o) => o.selected !== o.defaultSelected);
  const first = options.filter((o) => o.defaultSelected).at(-1) ?? (el.size > 1 ? undefined : options.find((o) => !isOff(o)));
  return el.selectedIndex !== (first ? options.indexOf(first) : -1);
};
const isChanged = (el: Field): boolean => {
  if (isTickable(el)) return el.checked !== el.defaultChecked;
  if (isSelect(el)) return isSelectChanged(el);
  return el.value !== el.defaultValue && !(el instanceof HTMLInputElement && el.value === cleanedValue(el));
};
const follows = (el: Field, { value, checked }: HostProps): boolean =>
  (value !== undefined || checked !== undefined) && (value === undefined || el.value === value) && (checked === undefined || (el as HTMLInputElement).checked === checked);

const fieldsIn = (container: Element): Field[] => [...container.querySelectorAll<Field>("input,textarea,select")];

/** "Back" and "reload" can bring back what fields had, without telling anybody. */
const isReturned = (): boolean => {
  const [visit] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
  return visit?.type === "reload" || visit?.type === "back_forward";
};
const isComposing = (el: Element): boolean => earlyEvents().filter((e) => e.target === el && e.type.startsWith("composition")).at(-1)?.type === "compositionstart";
const isByPerson = (el: Element): boolean => el === document.activeElement || earlyEvents().some((e) => e.target === el && e.type === "input");

const send = (el: Element, type: string, bubbles = true): void => void el.dispatchEvent(new Event(type, { bubbles }));

/** Tells the component as if it had happened just now, so its state takes it over or refuses it. */
const tell = (el: Element): void => {
  const isActive = el === document.activeElement;
  if (isActive) {
    send(el, "focus", false);
    send(el, "focusin");
  }
  // The word that an input method works on stays untouched until it is finished.
  if (isComposing(el)) send(el, "compositionstart");
  send(el, "input");
  if (!isActive || !isText(el)) send(el, "change");
};

/**
 * What the browser has put back is only a text that nobody finished. A choice may do something, such as open the page in another language or
 * follow somebody, and doing that again is wrong. And a state that knows better, from the address or from storage, is right.
 */
const settle = (el: Field, props: HostProps, isPutBack: boolean): void => {
  if (follows(el, props)) return;
  if (isPutBack && (!isText(el) || (props.value !== undefined && props.value !== (el as HTMLInputElement).defaultValue))) followState(el, props);
  else tell(el);
};

interface Kept {
  value: string;
  checked: boolean;
}

/**
 * Fields that somebody, or a password manager, has changed while the page was on its way. They keep what they have while the finished HTML
 * is taken over, and then the components hear about it.
 */
export class EarlyInput {
  private readonly kept = new Map<Element, Kept>();

  constructor(private readonly container: Element, private readonly propsOf: PropsOf) {
    for (const el of fieldsIn(container)) if (isChanged(el)) this.kept.set(el, { value: el.value, checked: (el as HTMLInputElement).checked });
  }

  /** Whether the page must not touch it yet. */
  has(el: Element): boolean {
    return this.kept.has(el);
  }
  /** For an element that people write in, of which only the component knows what it had. */
  keep(el: Element): void {
    this.kept.set(el, { value: "", checked: false });
  }

  /** Once everything is on the page, and what was stored is back. */
  tell(): void {
    stopEarlyEvents();
    const all = [...this.kept];
    const returned = isReturned();
    const known = new Set(fieldsIn(this.container).filter((el) => !this.kept.has(el)));
    for (const [el, was] of all) {
      const field = el.isConnected ? el : this.inPlaceOf(el as Field, was, known);
      const props = field && this.propsOf(field);
      if (!props) continue;
      // Of several radio buttons, the one that is on now says it all.
      if ((field as HTMLInputElement).type === "radio" && !was.checked) continue;
      this.kept.delete(el);
      if ("contenteditable" in (props.attrs ?? {})) tell(field);
      else settle(field as Field, props, returned && !isByPerson(el));
    }
    this.kept.clear();
    for (const [el] of all) if ((el as HTMLInputElement).type === "radio") followState(el, this.propsOf(el) ?? {});
    // Chrome only puts them back when it has read the page to its end, which is after the code of the page has begun.
    if (returned && document.readyState !== "complete") addEventListener("pageshow", () => this.lookAgain(), { once: true });
  }

  private lookAgain(): void {
    for (const el of fieldsIn(this.container)) {
      const props = this.propsOf(el);
      if (props && (el as HTMLInputElement).type !== "file" && (props.value !== undefined || props.checked !== undefined)) settle(el, props, !isByPerson(el));
    }
  }

  /** The HTML did not fit, so there is another element now. It is the same field when it has the same name, and no other one has. */
  private inPlaceOf(el: Field, was: Kept, fields: Set<Field>): Field | undefined {
    const nameOf = (f: Field) => [f.localName, f.type, f.id, f.name, isTickable(f) && f.value].join("\n");
    const same = el.id || el.name ? [...fields].filter((f) => nameOf(f) === nameOf(el)) : [];
    if (same.length !== 1 || el.type === "file") return undefined;
    if (isTickable(same[0])) same[0].checked = was.checked;
    else same[0].value = was.value;
    return same[0];
  }
}
