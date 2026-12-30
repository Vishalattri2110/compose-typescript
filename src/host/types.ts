export type HostNode = object;

/** Handle to the real element, set once it exists. Always null during HTML export. */
export interface ElementRef<E extends Element = HTMLElement> {
  current: E | null;
}

/**
 * Behavior a modifier adds to the real element, e.g. an observer or a gesture. Runs after the element is on the page,
 * never during HTML export. `setup` runs again only when `key` changes; `read()` always gives the latest value.
 */
export interface Attachment<T = any> {
  /** Unique per kind of behavior; the last one with the same name wins. */
  name: string;
  key?: unknown;
  value: T;
  setup: (element: HTMLElement, read: () => T) => (() => void) | void;
}

export interface HostProps {
  attrs?: Record<string, string | number | boolean | null | undefined>;
  /** Atomic classes, already registered with their CSS declarations. */
  classes?: string[];
  style?: Record<string, string>;
  /** Text content. Must not be combined with children. */
  text?: string;
  /** Input value controlled by state. */
  value?: string;
  checked?: boolean;
  ref?: ElementRef<any>;
  on?: Record<string, ((event: any) => void) | undefined>;
  attachments?: Attachment[];
}

/** What people did with finished HTML before it was taken over. */
export interface EarlyChanges {
  /** Whether the page must not touch the text or the value of this element yet. Never after tell(). */
  has(el: Element): boolean;
  /** Once everything is on the page, and what was stored is back. */
  tell(): void;
}

/** Render target. There are two: the browser DOM and an HTML string for export. */
export interface Host {
  /** false during export: effects do not run. */
  readonly interactive: boolean;
  create(tag: string, parent: HostNode): HostNode;
  /** The next element of finished HTML inside `parent`, when it is one like this. */
  adopt?(tag: string, parent: HostNode): HostNode | null;
  /** Puts a new element at the end of another new one. */
  append(parent: HostNode, node: HostNode): void;
  update(node: HostNode, props: HostProps): void;
  place(parent: HostNode, children: HostNode[]): void;
}

/** These have the words "true" and "false". Empty, as other attributes are when they are on, means nothing to a screen reader. */
export const isAria = (attribute: string): boolean => attribute.startsWith("aria-");
