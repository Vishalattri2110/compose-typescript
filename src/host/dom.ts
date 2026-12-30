import { flushSync } from "../runtime/composer.ts";
import { tellAboutEvent } from "../runtime/failures.ts";
import type { EarlyInput } from "./early-input.ts";
import { followState, syncValue } from "./field-value.ts";
import { isAria, type Host, type HostNode, type HostProps } from "./types.ts";

const SVG = "http://www.w3.org/2000/svg";

const NONE: Record<string, any> = {};

/** The error goes on to the browser, as from any listener. An async handler fails in its promise. */
const run = (el: Element, handler: () => unknown): void => {
  const fail = (error: unknown): never => {
    tellAboutEvent(el, error);
    throw error;
  };
  let result: unknown;
  try {
    result = handler();
  } catch (error) {
    fail(error);
  }
  if (result instanceof Promise) result.catch(fail);
};

/** On the element itself, because looking up thousands of them in a map takes longer than making them. */
const META = Symbol("props");
type Owned = Element & { [META]?: Meta };

/** What is known about an element. It listens to the events itself: the latest handler is looked up when one fires. */
class Meta implements EventListenerObject {
  props: HostProps = NONE;
  /** `isFinished`: it was in the HTML already, so what it has is not known yet. */
  constructor(private readonly element: HTMLElement, readonly isSvg: boolean, public isFinished: boolean) {
    (element as Owned)[META] = this;
  }

  handleEvent(e: Event): void {
    const { element: el } = this;
    const { type } = e;
    const handler = this.props.on?.[type];
    if (!handler) return;
    run(el, () => handler(e));
    if (type !== "input" && type !== "change") return;
    // Controlled input: if state rejects the change (e.g. a digits filter), the view follows state.
    flushSync();
    followState(el, this.props);
  }
}

/**
 * Which elements can stay where they are, given their old positions (-1 for new ones): the longest run that is already
 * in order. Moving an element takes its focus away, restarts its frames, and pauses its media.
 */
const longestRun = (positions: number[]): Set<number> => {
  /** ends[n] is the entry with the lowest position that a run of n + 1 can end with. */
  const ends: number[] = [];
  const before = new Array<number>(positions.length);
  positions.forEach((position, i) => {
    if (position < 0) return;
    let [low, high] = [0, ends.length];
    while (low < high) {
      const middle = (low + high) >> 1;
      if (positions[ends[middle]] < position) low = middle + 1;
      else high = middle;
    }
    before[i] = low ? ends[low - 1] : -1;
    ends[low] = i;
  });
  const run = new Set<number>();
  for (let i = ends.at(-1) ?? -1; i >= 0; i = before[i]) run.add(i);
  return run;
};

/** Makes `wanted` the children of an element. What is right already is not touched. */
const putInOrder = (parent: Element, wanted: Element[]): void => {
  if (!wanted.length) {
    if (parent.firstChild) parent.textContent = "";
    return;
  }
  let from = 0;
  let to = wanted.length;
  let first: ChildNode | null = parent.firstChild;
  let last: ChildNode | null = parent.lastChild;
  while (first && first === wanted[from]) {
    first = first.nextSibling;
    from++;
  }
  while (from < to && last === wanted[to - 1]) {
    last = last.previousSibling;
    to--;
  }
  // Between the two is everything that came, went, or moved.
  const middle = new Set<ChildNode>(wanted.slice(from, to));
  let next: Element | null = wanted[to] ?? null;
  const at = new Map<ChildNode, number>();
  for (let child = first; child && child !== next;) {
    const following: ChildNode | null = child.nextSibling;
    if (middle.has(child)) at.set(child, at.size);
    else child.remove();
    child = following;
  }
  const stays = longestRun([...middle].map((child) => at.get(child) ?? -1));
  while (to-- > from) {
    if (!stays.has(to - from)) parent.insertBefore(wanted[to], next);
    next = wanted[to];
  }
};

/** A text that is there already is changed, which is less work for the browser than another one in its place. */
const setText = (el: Element, text: string): void => {
  const only = el.firstChild;
  if (text && only?.nodeType === 3 && !only.nextSibling) (only as Text).data = text;
  else el.textContent = text;
};

/** What an element was last given. For tools. */
export const propsOf = (element: Element): HostProps | undefined => (element as Owned)[META]?.props;

const isSvg = (tag: string, parent: HostNode): boolean =>
  tag === "svg" || (((parent as Owned)[META]?.isSvg ?? (parent as Element).namespaceURI === SVG) && (parent as Element).localName !== "foreignObject");

export class DomHost implements Host {
  readonly interactive = true;
  /** The next child not yet claimed during hydration. */
  private cursors: Map<Element, Element | null> | null;

  /** `early`: what people did before the page was taken over, until tellEarlyInput(). From outside, so that parts in other sites come without its code. */
  constructor(private readonly container: Element, hydrate: boolean, private early: EarlyInput | null = null) {
    this.cursors = hydrate ? new Map([[container, container.firstElementChild]]) : null;
  }

  finishHydration(): void {
    this.cursors = null;
  }
  /** Hands over what was typed and chosen in the finished HTML. */
  tellEarlyInput(): void {
    this.early?.tell();
    this.early = null;
  }

  /** Whether the next element of the finished HTML inside `parent` has this mark. */
  isNext(parent: HostNode, tag: string, attribute: string, value: string): boolean {
    const next = this.cursors?.get(parent as Element);
    return next?.localName === tag && next.getAttribute(attribute) === value;
  }

  /** The rest of `parent` is made anew: what is there may have been changed already by content that then failed. */
  stopHydrating(parent: HostNode): void {
    this.cursors?.set(parent as Element, null);
  }

  adopt(tag: string, parent: HostNode): HostNode | null {
    const { cursors } = this;
    if (!cursors) return null;
    const existing = cursors.get(parent as Element);
    // HTML mismatch: from here on new elements are made, and place() cleans up the leftovers.
    if (existing?.localName !== tag) return cursors.set(parent as Element, null), null;
    cursors.set(parent as Element, existing.nextElementSibling);
    cursors.set(existing, existing.firstElementChild);
    new Meta(existing as HTMLElement, isSvg(tag, parent), true);
    return existing;
  }

  create(tag: string, parent: HostNode): HostNode {
    const svg = isSvg(tag, parent);
    const el = svg ? document.createElementNS(SVG, tag) : document.createElement(tag);
    new Meta(el as HTMLElement, svg, false);
    return el;
  }

  append(parent: HostNode, node: HostNode): void {
    (parent as Element).appendChild(node as Element);
  }

  update(node: HostNode, next: HostProps): void {
    const el = node as HTMLElement;
    const meta = (el as Owned)[META]!;
    const { isFinished, props } = meta;
    const { attrs: oldAttrs = NONE, style: oldStyle = NONE, classes: oldClasses = [] } = props;
    const { attrs = NONE, style = NONE, classes = [], text, value, checked } = next;

    for (const name in oldAttrs) if (!(name in attrs)) el.removeAttribute(name);
    for (const name in attrs) {
      const v = attrs[name];
      if (v === oldAttrs[name]) continue;
      if (v == null || v === false) el.removeAttribute(name);
      else el.setAttribute(name, v === true && !isAria(name) ? "" : String(v));
      // The muted attribute is only an initial value; without the property, browsers block autoplay.
      if (name === "muted") (el as HTMLMediaElement).muted = Boolean(v);
    }

    const names = classes.join(" ");
    if (names !== (isFinished ? (el.getAttribute("class") ?? "") : oldClasses.join(" "))) {
      if (names) el.setAttribute("class", names);
      else el.removeAttribute("class");
    }

    for (const p in oldStyle) if (!(p in style)) el.style.removeProperty(p);
    for (const p in style) if (style[p] !== oldStyle[p]) el.style.setProperty(p, style[p]);

    // What people write into an element is not in its props.
    if (text !== undefined && (isFinished || "contenteditable" in attrs ? el.textContent : props.text) !== text) {
      if (isFinished && "contenteditable" in attrs) this.early?.keep(el);
      if (!this.early?.has(el)) setText(el, text);
    }
    if (!this.early?.has(el)) {
      syncValue(el, value);
      if (checked !== undefined) (el as HTMLInputElement).checked = checked;
    }

    // The browser ignores a listener that it has already.
    for (const type in next.on) if (!props.on?.[type]) el.addEventListener(type, meta);

    if (next.ref) next.ref.current = el;
    meta.props = next;
    meta.isFinished = false;
  }

  place(parentNode: HostNode, children: HostNode[]): void {
    const parent = parentNode as Element;
    // The element that all of this is in may belong to another page.
    const props = parent === this.container ? undefined : (parent as Owned)[META]?.props;
    // textarea and text-only elements are managed by update(), not by the child list.
    if (children.length === 0 && (props?.text !== undefined || parent.localName === "textarea")) return;
    putInOrder(parent, children as Element[]);
    // A <select> value can only be applied once its <option>s exist, which may be in a group.
    const select = parent.localName === "select" ? parent : parent.localName === "optgroup" ? parent.closest("select") : null;
    if (select && !this.early?.has(select)) syncValue(select, (select as Owned)[META]?.props.value);
  }
}
