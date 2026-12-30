/**
 * Composables inside a page that was made with something else: WordPress, React, plain HTML. Each of them gets a shadow root, so the
 * styles of the page stay out and its own stay in. Two builds, also with different versions, can be on the same page.
 */
export { defineComposableElement, type ComposableElement, type ComposableElementOptions } from "./composable-element.ts";
export { renderIsolated } from "./render-isolated.ts";
export { Slot, type SlotProps } from "./slot.ts";
