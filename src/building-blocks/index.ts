/**
 * What packages of components need besides compose-typescript itself: the parts that Basic components are made of. Compose UI is
 * built on them too. Most apps never need this entry: a Basic component with a look of its own is shorter.
 */

/** For components that take their options and their content, or only their content. */
export { splitArgs, type ContainerWidget } from "../foundation/element.ts";
/**
 * emit() makes one HTML element from what a Modifier says: emit("div", modifier.toProps(), content). Element() is shorter in most places.
 * The attributes, styles, and events of toProps() are shared by every element with this chain. Spread them to add some of your own.
 */
export { emit } from "../runtime/composer.ts";
export type { HostProps } from "../host/types.ts";
export { textProps } from "../basic/text/basic-text.ts";
export { textCss } from "../basic/text/text-css.ts";
export { TextInput, type TextElement, type TextInputProps } from "../basic/text/text-input.ts";
/** Sends the value of something that is not a field itself along with the form around it. */
export { FormValue } from "../basic/text/form-value.ts";
/** Reads something aloud, also while a dialog is open. */
export { announce, prepareLiveRegion } from "../basic/text/live-region.ts";
export { isTextEntry } from "../style/modifier/text-entry.ts";
export { selectedAttribute } from "../style/modifier/semantics.ts";
export { VelocityTracker } from "../style/modifier/velocity-tracker.ts";
/** For contrast themes, where browsers take away every background. */
export { forcedShape, useForcedColors } from "../style/forced-colors.ts";

/** For a design system of one's own: `colors`, `parts`, and `components` in its theme, and a `modifier` that always wins. */
export { defineLooks, lookModifier, type Look, type Looks } from "../basic/look/define-looks.ts";
/** The durations of its theme for the animations of overlays, which need numbers. */
export { tweenFromTheme } from "../basic/look/tween-from-theme.ts";

/** Buttons and choices. */
export { emitButton, emitLoadingLabel, type PressProps } from "../basic/choice/button.ts";
export { pressReset } from "../basic/choice/press-reset.ts";
export { pressedState } from "../basic/choice/toggle-button.ts";
export { ENDS as SLIDER_ENDS, rememberRangeControl, type RangeBehavior, type RangeControl } from "../basic/choice/range-slider.ts";
export { turnedArrows } from "../basic/choice/slider-layout.ts";
export { fractionOf, type Scale } from "../basic/choice/slider-math.ts";
/** A number as a BasicNumberStepper shows it, for words around it. */
export { writeNumber } from "../basic/steps/number-steps.ts";

/** Goes on while the button is held down. */
export { holdToRepeat } from "../basic/steps/hold-to-repeat.ts";
/** The same number for the same name, to choose a color by. */
export { numberOfName } from "../basic/identity/initials.ts";

/** Bars and rows of tabs that move, or that scroll sideways. */
export { barScroll, scrollerOf, type BarScrollOptions } from "../basic/navigation/bar-scroll.ts";
export { onScrollEnds, scrollTabs, scrollToOpenTab, type ScrollEnds, type ScrollEndsOptions, type ScrollToTabOptions } from "../basic/choice/tab-scroll.ts";

/** Where the letters are that somebody searched for. */
export { findMatches } from "../basic/overlay/search-text.ts";
/** How many results there are, said only when the person has stopped typing. */
export { rememberSettledWords } from "../basic/text/settled-words.ts";

/** Things above the page: what closes them, what keeps the focus, and where they are. */
export { rememberPresence, type Presence } from "../basic/overlay/presence.ts";
export { addBackEntry } from "../basic/overlay/back-entry.ts";
export { isTopLayer, pushLayer } from "../basic/overlay/layers.ts";
export { lockPageScroll } from "../basic/overlay/page-scroll.ts";
export { scrollStop } from "../basic/overlay/scroll-stop.ts";
/** For what covers the whole screen without being a dialog. */
export { followKeyboard } from "../basic/overlay/follow-keyboard.ts";
export { closeWhenLeft, holdFocus } from "../basic/overlay/hold-focus.ts";
export type { ModalParts, ModalProps } from "../basic/overlay/modal-controller.ts";
export { ModalSurface } from "../basic/overlay/modal-surface.ts";
export { PopupSurface, type PopupSurfaceProps } from "../basic/overlay/popup-surface.ts";
export { MenuSurface, type MenuSurfaceProps } from "../basic/overlay/menu-surface.ts";
export { rememberSubMenu } from "../basic/overlay/remember-submenu.ts";
export { TooltipSurface, type TooltipSurfaceProps } from "../basic/overlay/tooltip-surface.ts";
export { DismissWhenHidden, measureSheet } from "../basic/overlay/draggable-sheet.ts";
export { dragsSheet, SheetScroll } from "../basic/overlay/sheet-drag.ts";
export { ComboboxState, LocalCombobox } from "../basic/overlay/combobox-state.ts";
export { rememberCombobox, type Combobox, type ComboboxBehavior } from "../basic/overlay/remember-combobox.ts";

/** Inside another site, components are in a shadow root, where the document finds neither the focus nor ids. These ask from an element. */
export { focusedNear, rootOf, targetNear } from "../host/root-of.ts";

/** Long lists and tables, of which only the rows in view are on the page. */
export { collectItems } from "../lazy/lazy-items.ts";
export type { LazyConfig, LazyLayout } from "../lazy/lazy-layout.ts";
export { lazyAttachment } from "../lazy/lazy-list.ts";
export { flowPlacer, rowPlacer } from "../lazy/lazy-placer.ts";
export { LazyRows, type LazyRowsProps } from "../lazy/lazy-rows.ts";

/** Runs when somebody gets near the end of a list. */
export { onReached } from "../paging/reached.ts";

/** For tables. */
export { columnDrag, type ColumnDrag } from "../basic/table/column-drag.ts";
export { sortRowsBy, type RowOrder, type SortValue } from "../basic/table/sort-rows.ts";
/** For tables for data: the words given to one, and those of the app. It says which ones are missing. */
export { rememberDataTableLabels } from "../basic/data-table/data-table-labels.ts";

/** Something that comes and goes, for elements that are not made by AnimatedVisibility. */
export { PresenceAnimator } from "../animation/presence-animator.ts";
/** What an `animationSpec` says for one element, and whether anything may move at all: not when it is null, or for people who asked for less motion. */
export { canMove, specFor } from "../animation/element-spec.ts";

/** false in exported HTML and in the first composition, which have to be the same. */
export { rememberMounted } from "../foundation/mounted.ts";
/** For a class with state that rememberSaveable() keeps: `[ADOPT](saved)` takes over what was saved, without a new object. */
export { ADOPT } from "../saveable/saver.ts";

/** For a `Markdown` with a look of its own, around BasicMarkdown: the name of a table, the direction of a text, and options that stay the same object. */
export { tableNameOf } from "../markdown/content/block-content.ts";
export { directionOf } from "../markdown/content/text-direction.ts";
export { rememberSame } from "../markdown/content/markdown-look.ts";
