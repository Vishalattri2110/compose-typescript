/**
 * What the page in the frame and the stage around it know of each other. They have the same origin, so they call each other directly:
 * the browser keeps every other page out, and there is no message that somebody else could send.
 */
import type { Breakpoint } from "../../style/breakpoints.ts";

/** A choice of how the page looks, such as light and dark. */
export interface PageSwitch {
  id: string;
  label: string;
  options: readonly (readonly [value: string, name: string])[];
  value: string;
  change(value: string): void;
}
export interface BreakpointQuery {
  name: Breakpoint;
  /** `(min-width:48rem)` */
  query: string;
}
/** The page, as far as the stage asks it. */
export interface PageSide {
  breakpoints(): BreakpointQuery[];
  switches(): PageSwitch[];
  /** The keys were pressed outside of the page. */
  toggle(): void;
}
/** The stage, as far as the page asks it. */
export interface StageLink {
  /** Around the page. The panel is there. */
  readonly window: Window & typeof globalThis;
  /** false for a page that is only shown next to it in another size. It has no panel and no button. */
  readonly isMain: boolean;
  /** Puts the panel next to the page, in place of the one that the page before had. */
  connect(panel: HTMLElement, page: PageSide): void;
  setOpen(isOpen: boolean): void;
  /** What the panel takes of the window. */
  leaveRoom(room: { left?: number; right?: number; bottom?: number }): void;
  setTheme(theme: string | undefined): void;
  /** Breakpoints or switches may have changed. The app only sets them once it has started. */
  update(): void;
  /** For the keys, when they are pressed in a page that has no panel. */
  toggle(): void;
}

/** On the window of the stage, where boot.ts looks for it. `true` on a page that could have one. */
export const STAGE = Symbol.for("compose-typescript:stage");
/** On the window of a page in the frame. */
export const LINK = Symbol.for("compose-typescript:stage-link");

type Marked = Record<symbol, unknown>;
export const stageLink = (): StageLink | null => ((window as unknown as Marked)[LINK] as StageLink | undefined) ?? null;
export const isSidePage = (): boolean => stageLink()?.isMain === false;
export const mayHaveStage = (): boolean => (window as unknown as Marked)[STAGE] === true;
