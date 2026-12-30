/**
 * Inside a shadow root the page only sees the element that holds it: `document.activeElement`, `document.getElementById()`, and the target
 * of an event stop there. compose-typescript/embed renders into one, so whoever looks for something asks from an element.
 */
export const rootOf = (el: Node | null | undefined): Document | ShadowRoot => {
  const root = el?.getRootNode();
  return root && "host" in root ? (root as ShadowRoot) : document;
};

/** Where to listen for what does not leave a shadow root, such as scrolling. With `capture`, because it does not bubble either. */
export const rootsAround = (el: Node): (Window | ShadowRoot)[] => {
  const root = rootOf(el);
  return root === document ? [window] : [window, root as ShadowRoot];
};

/** What has the focus, seen from this element. */
export const focusedNear = (el: Node | null | undefined): Element | null => (el?.getRootNode() as Document | undefined)?.activeElement ?? document.activeElement;

/** Where an event happened, seen from this element. For listeners on the document and on the window. */
export const targetNear = (e: Event, el: Node): Node => {
  const root = rootOf(el);
  return (root === document ? e.target : e.composedPath().find((x) => (x as Node).getRootNode?.() === root) ?? e.target) as Node;
};

/** The element around this one, also out of a shadow root. */
export const parentOf = (el: Element): HTMLElement | null => el.parentElement ?? ((el.parentNode as ShadowRoot | null)?.host as HTMLElement | undefined) ?? null;

/** On the element that stands for <body> inside another site. */
export const PAGE = "data-k-page";
/** Where something goes that belongs to no place on the page, such as the picture of what is dragged. */
export const homeOf = (el: Element | null | undefined): Element => el?.closest(`[${PAGE}]`) ?? document.body;
