import { replaceScrollLock } from "../basic/overlay/page-scroll.ts";
import { DomHost } from "../host/dom.ts";
import { PAGE } from "../host/root-of.ts";
import { Composition, type Content } from "../runtime/composer.ts";
import { replaceModeKeeper } from "../style/color-mode.ts";
import { hasOwnPage, type StyleRegistry } from "../style/css-registry.ts";
import { pageStyleOf, type ThemeOrStyle } from "../style/page-css.ts";
import { GuestPage } from "./guest-page.ts";
import { FRAME, isolatedStylesFor, lockForeignPage, withRegistry } from "./isolated-styles.ts";
import { chooseMode, followPageMode } from "./page-mode.ts";

class IsolatedComposition extends Composition {
  constructor(container: Element, private readonly registry: StyleRegistry, private readonly onClosed: () => void) {
    super(new DomHost(container, false), container);
  }
  override render(content: Content): void {
    withRegistry(this.registry, () => super.render(content));
  }
  override flush(): void {
    withRegistry(this.registry, () => super.flush());
  }
  override dispose(): void {
    super.dispose();
    this.onClosed();
  }
}

let isReady = false;
/** What belongs to the page of somebody else is left alone. */
const prepareOnce = (): void => {
  if (isReady) return;
  isReady = true;
  replaceScrollLock(lockForeignPage);
  // Next to an app from the same build, the mode is that of its page.
  if (!hasOwnPage()) replaceModeKeeper(chooseMode);
};

const box = (parent: Element | ShadowRoot, ...names: string[]): HTMLElement => {
  const element = document.createElement("div");
  for (const name of names) element.setAttribute(name, "");
  parent.append(element);
  return element;
};

export const renderInShadow = (container: Element, content: Content, given: ThemeOrStyle | undefined, delegatesFocus: boolean): Composition => {
  prepareOnce();
  const { registry, sheet } = isolatedStylesFor(pageStyleOf(given));
  const root = container.shadowRoot ?? container.attachShadow({ mode: "open", delegatesFocus });
  root.replaceChildren();
  root.adoptedStyleSheets = [sheet];
  // What is said aloud and what is dragged lies in the page, next to the content, so the content has an element of its own.
  const page = box(box(root, FRAME), PAGE, "data-k-through");
  const inside = box(page);
  page.style.height = inside.style.height = "100%";
  const stopFollowing = followPageMode(container, page);
  const composition = new IsolatedComposition(inside, registry, () => {
    stopFollowing();
    root.replaceChildren();
  });
  composition.render(() => GuestPage(container, content));
  return composition;
};

/**
 * Like renderComposable(), for a page that is not yours. The styles of the page do not get in, nothing of its own gets out, and it is light
 * or dark like the page. The element gets a shadow root, so what the page wrote inside of it is hidden: show it with Slot().
 *
 *   const price = renderIsolated(document.querySelector("#price")!, () => PriceTable({ plan: "pro" }));
 *   price.dispose(); // when the page takes the element away
 *
 * The last argument is a theme, or all of `{ theme, themes, globalStyles }`. Everything from one build shares its state and its styles.
 */
export const renderIsolated = (container: Element, content: Content, style?: ThemeOrStyle): Composition => renderInShadow(container, content, style, false);
