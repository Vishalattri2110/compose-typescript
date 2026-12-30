/**
 * Core of the framework: the Group tree (the counterpart of the Compose slot table).
 *
 * The Vite plugin turns `Column(a, b)` into `$c("file:12", Column, a, b)`.
 * That key is unique per call site, so `remember` is safe inside `if` and `for`,
 * unlike React hooks.
 */
import { syncAttachments } from "./attachments.ts";
import type { ErrorMoment } from "./error-report.ts";
import { findBoundary, isInApp, logHandled, markReported, noteMaker, notePlace, raise, tell, wasReported, type Catcher } from "./failures.ts";
import { clearDeps, NO_DEPS, swapObserver, withObserver, type Observer } from "./state.ts";
import type { Host, HostNode, HostProps } from "../host/types.ts";

type Fn = (...args: any[]) => any;
export type Content = () => void;

let nextOrder = 0;

/** Most groups have no children, arguments, or states that they read. They share these, and whoever adds something makes a list of its own. */
const NONE: any[] = [];
if (import.meta.env.DEV) Object.freeze(NONE);

/**
 * Most composables only make one element, such as a Text or a Column. Their group has that element itself, instead of a second group
 * for it. Once something else comes next to the element, it gets its own group after all: see setApart(). These say how far it is.
 */
const NEVER = 0;
/** Nothing was made yet. */
const FREE = 1;
/** It has the element from the last time, and it is not known yet whether that stays the only one. */
const KEPT = 2;
/** The content of the element runs now. */
const OPEN = 3;
/** The content has run. */
const DONE = 4;

export class Group implements Observer {
  deps: Set<any> = NO_DEPS;
  /** While it runs, still the list of the last time for as long as nothing is different. */
  children: Group[] = NONE;
  fn: Fn | null = null;
  args: unknown[] = NONE;
  result: unknown;
  dirty = false;
  disposed = false;
  composed = false;
  node: HostNode | null = null;
  /** Value owned by remember / an effect. */
  slot: any;
  locals: Map<object, unknown> | null = null;
  /** The nearest group around it that has some, so nobody has to ask all in between. */
  provider: Group | null = null;
  onDispose: (() => void) | null = null;
  /** Lambdas made while this group ran, kept for its next run. See $m. */
  lambdas: KeptLambda[] | null = null;
  /** Owns one remembered value or effect and nothing on the page. */
  isSlot = false;
  /** Holds the content of movableContentOf(): leaving a place does not end it right away. */
  movable = false;
  /** Kept for later by ReusableContentHost, with its elements off the page. */
  hidden = false;
  /** Set on the group of an ErrorBoundary. */
  catcher: Catcher | null = null;
  readonly order = nextOrder++;
  /** How often it ran, and how often nothing had changed for it. For the dev server; builds do not have these. */
  declare runs: number;
  declare skips: number;

  // Only used while composition is running.
  old: Group[] = NONE;
  /** Found again before its turn. */
  taken = false;
  /** Its element was just made, and everything inside goes to its end. */
  isNew = false;

  depth = 0;
  /** NEVER for groups that are no composables. `tag` is the key that a group for the element would have. */
  own: number = NEVER;
  tag = "";

  constructor(
    readonly key: unknown,
    public parent: Group | null,
    readonly root: Composition,
    readonly restartable: boolean,
  ) {
    if (parent) this.moveTo(parent);
    if (import.meta.env.DEV) this.runs = this.skips = 0;
  }

  moveTo(parent: Group): void {
    this.parent = parent;
    this.depth = parent.depth + 1;
    this.provider = parent.locals ? parent : parent.provider;
  }

  notify(): void {
    if (this.dirty || this.disposed) return;
    this.dirty = true;
    this.root.invalidate(this);
  }
}

let current: Group | null = null;

export const currentGroup = (api: string): Group => {
  if (!current) throw new Error(`${api} can only be called inside a composable function.`);
  return current;
};
/** What is running right now. For tools. */
export const runningGroup = (): Group | null => current;

// Where the group that runs is in what it had the last time.
let at = 0;
/** From the first difference on: what is left, by key and in its order. */
let left: Map<unknown, Group[]> | null = null;
let oldLambdas: KeptLambda[] | null = null;
let lambdaAt = 0;

/** Find the first group with the same key that is left from the last time, or create a new one. `parent` is the group that runs. */
export const takeChild = (parent: Group, key: unknown, restartable: boolean): Group => {
  if (parent.own === KEPT || parent.own === DONE) setApart(parent);
  const { old } = parent;
  let found: Group | undefined;
  if (!left && at < old.length) {
    if (Object.is(old[at].key, key)) {
      found = old[at++];
      // Everything is as it was, so the list can stay too.
      if (parent.children === old) return found;
    } else {
      left = new Map();
      for (const g of old.slice(at)) {
        const same = left.get(g.key);
        if (same) same.push(g);
        else left.set(g.key, [g]);
      }
    }
  }
  if (left) {
    found = left.get(key)?.shift();
    if (found) found.taken = true;
  }
  if (parent.children === old) parent.children = old.slice(0, at);
  const group = found ?? new Group(key, parent, parent.root, restartable);
  parent.children.push(group);
  return group;
};

/** Ends what was not found again. The first `end` groups were. */
const sweep = (g: Group, end: number, isMoved: boolean): void => {
  const { old } = g;
  g.old = NONE;
  if (end < old.length && g.children === old) g.children = old.slice(0, end);
  for (let i = end; i < old.length; i++) {
    if (!old[i].taken) {
      isMoved = true;
      dispose(old[i]);
    }
    old[i].taken = false;
  }
  if (isMoved) g.root.markPlacement(g);
};

/** Gives the element of the group that runs a group of its own, with everything that is inside. */
const setApart = (g: Group): void => {
  const apart = new Group(g.tag, g, g.root, false);
  const isOver = g.own === DONE;
  if (isOver) sweep(g, at, left !== null);
  apart.children = g.children;
  for (const child of apart.children) child.parent = apart;
  apart.node = g.node;
  apart.slot = g.slot;
  apart.onDispose = g.onDispose;
  apart.fn = noop;
  g.node = g.slot = g.onDispose = null;
  g.own = NEVER;
  g.children = [apart];
  // What is not over is something from the last time, and may be found again.
  g.old = isOver ? NONE : g.children;
  at = 0;
  left = null;
  g.root.markPlacement(apart);
  if (import.meta.env.DEV) noteMaker(apart.node!, apart);
};

/** In dev, hot reload swaps old functions for their latest version. Set by hot.ts. */
let latestVersion: ((fn: Fn) => Fn) | null = null;
export const setLatestVersion = (lookup: (fn: Fn) => Fn): void => {
  latestVersion = lookup;
};
const latest = (fn: Fn): Fn => (import.meta.env.DEV && latestVersion ? latestVersion(fn) : fn);

/** Lets tests and tools see which composables run. Dev only. */
export interface RunObserver {
  /** Right before a composable runs. `g.args` are still those of the last time. */
  started(g: Group, fn: Fn, args: readonly unknown[]): void;
  /** Also called when it failed. */
  ended?(g: Group): void;
}
let runObserver: RunObserver | null = null;
export const inspectRuns = (observer: RunObserver | null): void => {
  runObserver = observer;
};
export const observeRuns = (observer: ((fn: Fn) => void) | null): void => inspectRuns(observer && { started: (_g, fn) => observer(fn) });

/** Lets the dev server find work that starts itself again. Dev only. */
export interface LoopObserver {
  /** The next pass is about to run these, the outermost first. After `left` more passes, recomposition is stopped. */
  pass(batch: readonly Group[], left: number): void;
  /** Whose effect runs now, until the next call. Null after the last one. */
  effect(owner: Group | null): void;
  /** What is known about why it did not stop, for the message of the error. Empty when nothing is. */
  stopped(g: Group): string;
}
let loopObserver: LoopObserver | null = null;
export const inspectLoops = (observer: LoopObserver | null): void => {
  loopObserver = observer;
};

export const compose = (g: Group, fn: Fn, args: unknown[]): unknown => {
  fn = latest(fn);
  if (import.meta.env.DEV && g.restartable) {
    g.runs++;
    runObserver?.started(g, fn, args);
  }
  const outer = current;
  const outerAt = at;
  const outerLeft = left;
  const outerLambdas = oldLambdas;
  const outerLambdaAt = lambdaAt;
  let outerObserver: Observer | null = null;
  if (g.restartable) {
    clearDeps(g);
    outerObserver = swapObserver(g);
  }
  g.dirty = false;
  g.fn = fn;
  g.args = args;
  g.old = g.children;
  if (g.own > FREE) g.own = KEPT;
  oldLambdas = g.lambdas;
  g.lambdas = null;
  current = g;
  at = lambdaAt = 0;
  left = null;
  try {
    g.result = args.length ? fn(...args) : fn();
    g.composed = true;
    return g.result;
  } catch (error) {
    // It is only half there, so the same arguments are no reason to skip it the next time.
    if (g.restartable) g.composed = false;
    if (import.meta.env.DEV) notePlace(g, error);
    throw error;
  } finally {
    if (g.restartable) swapObserver(outerObserver);
    if (g.own === KEPT) setApart(g);
    const end = at;
    const isMoved = left !== null;
    current = outer;
    at = outerAt;
    left = outerLeft;
    oldLambdas = outerLambdas;
    lambdaAt = outerLambdaAt;
    g.isNew = false;
    sweep(g, end, isMoved);
    if (import.meta.env.DEV && runObserver && g.restartable) runObserver.ended?.(g);
  }
};

export const dispose = (g: Group): void => {
  if (g.disposed) return;
  if (g.movable && !g.root.closing) {
    g.root.movables!.detach(g);
    return;
  }
  g.disposed = true;
  clearDeps(g);
  for (const c of g.children) dispose(c);
  runCleanup(g);
  // Whoever still has this group does not have the rest of the page with it.
  g.children = g.args = NONE;
  g.onDispose = g.lambdas = g.locals = g.slot = g.result = null;
  if (g.parent) g.node = null;
  if (!import.meta.env.DEV) g.fn = null;
};

/** A cleanup that fails must not stop the others, or their effects would go on forever. */
export const runCleanup = (g: Group): void => {
  try {
    g.onDispose?.();
  } catch (error) {
    g.root.cleanupFailed(g, error);
  }
};

interface Equatable {
  equals(other: unknown): boolean;
}
const isPlain = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && Object.getPrototypeOf(v) === Object.prototype;

/** Plain objects are compared by content two levels deep, enough for `{ attrs: { ... }, on: { ... } }`. */
const PROPS_DEPTH = 2;
export const sameArg = (a: unknown, b: unknown, depth: number): boolean => {
  if (Object.is(a, b)) return true;
  if (typeof a === "object" && a && typeof (a as Partial<Equatable>).equals === "function") {
    return (a as Equatable).equals(b);
  }
  if (depth && isPlain(a) && isPlain(b)) {
    const ka = Object.keys(a);
    return ka.length === Object.keys(b).length && ka.every((k) => k in b && sameArg(a[k], b[k], depth - 1));
  }
  return false;
};

/** true while everything has to run again, because something changed that is not tracked per reader. */
let forcing = false;
export const isForcing = (): boolean => forcing;
export const withForcing = (force: boolean, block: () => void): void => {
  const before = forcing;
  forcing ||= force;
  try {
    block();
  } finally {
    forcing = before;
  }
};

/** Skipping: with the same arguments and no changed state there is no need to run again. */
export const composeUnlessSame = (g: Group, fn: Fn, args: unknown[]): unknown => {
  if (g.composed && g.fn === fn && g.args.length === args.length) {
    let same = true;
    for (let i = 0; i < args.length; i++) {
      // An equal argument stays the old object, so lambdas that capture it can stay the same too.
      if (sameArg(g.args[i], args[i], PROPS_DEPTH)) args[i] = g.args[i];
      else same = false;
    }
    if (same && !g.dirty && !forcing) {
      if (import.meta.env.DEV) g.skips++;
      return g.result;
    }
  }
  return compose(g, fn, args);
};

/** A composable call. Inserted by the plugin, never written by hand. */
export const $c = (key: unknown, fn: Fn, ...args: unknown[]): unknown => {
  fn = latest(fn);
  if (!current) return fn(...args);
  const g = takeChild(current, key, true);
  if (!g.fn) g.own = FREE;
  return composeUnlessSame(g, fn, args);
};

interface KeptLambda {
  key: unknown;
  lambda: Fn;
  captures: unknown[];
}

/**
 * A lambda and the values it captures. Gives back the one from the previous run while those values are the same,
 * so what receives it can be skipped. Inserted by the plugin, which knows the captures.
 */
export const $m = <F extends Fn>(key: unknown, lambda: F, ...captures: unknown[]): F => {
  if (!current) return lambda;
  let kept: KeptLambda = { key, lambda, captures };
  // One call site can run many times here, in a loop without key(). Mostly it is the next one.
  for (let i = lambdaAt; oldLambdas && i < oldLambdas.length && i < lambdaAt + FAR; i++) {
    if (oldLambdas[i].key !== key) continue;
    if (oldLambdas[i].captures.every((v, n) => Object.is(v, captures[n]))) kept = oldLambdas[i];
    lambdaAt = i + 1;
    break;
  }
  if (current.lambdas) current.lambdas.push(kept);
  else current.lambdas = [kept];
  return kept.lambda as F;
};
/** A lambda that is not found only costs a run of whoever gets it. */
const FAR = 100;

/** For composables that return a value (`remember*`): not restartable, never skipped. */
export const $r = (key: unknown, fn: Fn, ...args: unknown[]): unknown => {
  if (!current) return latest(fn)(...args);
  return compose(takeChild(current, key, false), fn, args);
};

/** Gives an item its identity, like `key(id) { ... }` in Compose. */
export const key = <T>(id: unknown, content: () => T): T => {
  const parent = currentGroup("key()");
  return compose(takeChild(parent, `key:${typeof id}:${String(id)}`, false), content, NONE) as T;
};

/** A small group holding one value, the basis of remember and effects. */
export const slotGroup = (name: string): Group => {
  const g = takeChild(currentGroup(name), `#${name}`, false);
  g.isSlot = true;
  return g;
};

/** The lowest-level primitive: one HTML element. */
export const emit = (tag: string, props: HostProps, content?: Content): void => {
  const parent = currentGroup("A composable");
  if (import.meta.env.DEV && content && props.text !== undefined) {
    throw new Error(`<${tag}>: "text" and content cannot be used together. Use Text() inside the content.`);
  }
  const key = (tagKeys[tag] ??= `<${tag}>`);
  const isMerged = parent.own === FREE ? !parent.children.length : parent.own === KEPT && parent.tag === key;
  const g = isMerged ? parent : takeChild(parent, key, false);
  const { host } = g.root;
  if (!g.node) makeNode(g, tag, content !== undefined);
  host.update(g.node!, props);
  if (host.interactive && (props.attachments || g.slot)) syncAttachments(g, g.node!, props.attachments);
  if (!isMerged) {
    if (content || g.fn) compose(g, content ?? noop, NONE);
    return;
  }
  g.tag = key;
  g.own = OPEN;
  try {
    content?.();
  } finally {
    g.own = DONE;
    g.isNew = false;
  }
};
const noop = () => {};

const tagKeys: Record<string, string> = {};

const makeNode = (g: Group, tag: string, hasContent: boolean): void => {
  const { host } = g.root;
  const holder = nearestHostGroup(g.parent!);
  const existing = host.adopt?.(tag, holder.node!);
  g.node = existing ?? host.create(tag, holder.node!);
  // Finished HTML can have more in it than what is composed now.
  if (existing) g.root.markPlacement(g);
  // A <select> gets its value when its options are placed.
  else g.isNew = hasContent && !/^(select|optgroup)$/.test(tag);
  // What is new is put together before it goes on the page, in one piece.
  if (holder.isNew) host.append(holder.node!, g.node);
  else g.root.markPlacement(holder);
  if (import.meta.env.DEV) noteMaker(g.node, g);
};

const nearestHostGroup = (g: Group): Group => {
  let p = g;
  while (!p.node) p = p.parent!;
  return p;
};
export const nearestNode = (g: Group): HostNode => nearestHostGroup(g).node!;

const collectNodes = (g: Group, out: HostNode[]): void => {
  for (const c of g.children) {
    if (c.hidden) continue;
    if (c.node) out.push(c.node);
    else collectNodes(c, out);
  }
};

/** The keys of a group on the way up, the innermost first. An element without a group of its own has its place there too. */
export const keysOf = function* (g: Group | null): Generator<unknown> {
  // Next to the element, not in it.
  for (let isInside = g?.own === OPEN; g; g = g.parent, isInside = true) {
    if (isInside && g.own > FREE) yield g.tag;
    yield g.key;
  }
};

/** Keeps track of movable content. Set by movable-content.ts once a composition uses it. */
export interface MovableGroups {
  /** The place of this content is gone. It ends when the pass is over, unless it shows up somewhere else. */
  detach(g: Group): void;
  /** true when this scope is inside detached content. It is queued again if the content finds a new place. */
  postpone(g: Group): boolean;
  /** Moves content to its new place and ends what was not placed again. */
  settle(): void;
}

interface Effect {
  run: () => void;
  owner: Group;
}

const MAX_PASSES = 100;
const compositions = new Set<Composition>();

export class Composition {
  private root: Group;
  private queue = new Set<Group>();
  private placement = new Set<Group>();
  private effects: Effect[] = [];
  /** Errors that no boundary took. They come out once everything else is done. */
  private errors: unknown[] = [];
  private scheduled = false;
  /** @internal Used by rememberId(). */
  nextId = 1;
  /** @internal */
  movables: MovableGroups | null = null;
  /** @internal The whole tree is going away, so nothing can move anymore. */
  closing = false;

  constructor(readonly host: Host, container: HostNode) {
    this.root = new Group("root", null, this, true);
    this.root.node = container;
  }

  /** @internal */
  render(content: Content): void {
    compositions.add(this);
    try {
      compose(this.root, content, NONE);
    } catch (error) {
      // Nothing is on the page yet, and the caller has to know. A server tells about the error itself.
      if (this.host.interactive) tell(this.root, error, "compose", false);
      markReported(error);
      throw error;
    }
    this.finish();
    this.flush();
  }

  /** @internal Used by hot reload: rerun the nearest scope of every matching group, and what failed before. */
  invalidateWhere(matches: (g: Group) => boolean): void {
    const visit = (g: Group) => {
      if (g.hidden) return; // runs from scratch when it is shown again
      g.catcher?.retry();
      if (matches(g) || (g.restartable && g.fn && !g.composed)) {
        let scope = g;
        while (!scope.restartable) scope = scope.parent!;
        scope.notify();
      }
      for (const c of g.children) visit(c);
    };
    visit(this.root);
  }

  /** @internal For HTML export: the result is read once and never recomposed. */
  renderOnce(content: Content): void {
    try {
      this.render(content);
    } finally {
      this.close(); // a server goes on after a page that failed
    }
    this.surface();
  }

  private close(): void {
    compositions.delete(this);
    this.closing = true;
    dispose(this.root);
  }

  /** @internal */
  invalidate(g: Group): void {
    this.queue.add(g);
    if (this.scheduled) return;
    this.scheduled = true;
    queueMicrotask(() => this.flush());
  }

  /** @internal */
  markPlacement(g: Group): void {
    this.placement.add(nearestHostGroup(g));
  }

  /** @internal Called while composing. An error in it belongs to the group that is running now. */
  afterCommit(effect: () => void): void {
    this.effects.push({ run: effect, owner: current ?? this.root });
  }

  /** @internal Rerun only the scopes that read changed state. */
  flush(): void {
    if (current) return; // composition is in progress; the next microtask picks this up
    this.scheduled = false;
    let passes = 0;
    while (this.queue.size) {
      if (++passes > MAX_PASSES) {
        const [first] = this.queue;
        // They are not marked as changed anymore, so the next change can reach them.
        for (const g of this.queue) g.dirty = false;
        this.queue.clear();
        const why = (import.meta.env.DEV && loopObserver?.stopped(first)) || "State is probably changed directly inside a composable.";
        this.leaveOpen(first, new Error(`Recomposition does not stop. ${why}`), "compose");
        break;
      }
      // Parents first: once a parent reruns, its children are no longer dirty.
      const batch = [...this.queue].sort((a, b) => a.depth - b.depth || a.order - b.order);
      this.queue.clear();
      if (import.meta.env.DEV) loopObserver?.pass(batch, MAX_PASSES - passes);
      for (const g of batch) {
        if (g.dirty && !g.disposed && g.fn && !this.movables?.postpone(g)) this.attempt(g);
      }
      this.finish();
    }
    this.surface();
  }

  /** @internal Runs a group on its own. When it fails, the others still get their turn. */
  attempt(g: Group, work: () => void = () => void compose(g, g.fn!, g.args)): void {
    try {
      work();
    } catch (error) {
      this.failed(g, error, "compose");
    }
  }

  private failed(g: Group, error: unknown, during: ErrorMoment): void {
    // An effect of content that a boundary has already replaced.
    const isGone = g.disposed;
    const boundary = isGone ? null : findBoundary(g, during);
    if (boundary || isGone) {
      tell(g, error, during, true, boundary?.catcher!.onError);
      logHandled(error);
    } else this.leaveOpen(g, error, during);
    if (!boundary) return;
    boundary.catcher!.take(error);
    this.attempt(boundary);
  }

  /** Nothing is shown in place of the broken part. */
  private leaveOpen(g: Group, error: unknown, during: ErrorMoment): void {
    if (this.host.interactive) tell(g, error, during, false);
    if (isInApp(g)) raise(error);
    else this.errors.push(error);
  }

  /** @internal What it belonged to is leaving, so there is nothing to show a fallback for. */
  cleanupFailed(g: Group, error: unknown): void {
    this.leaveOpen(g, error, "effect");
  }

  /** @internal For effects that fail later, after an `await`. Returns false when no boundary steps in. */
  failedLater(g: Group, error: unknown, during: ErrorMoment): boolean {
    if (wasReported(error)) return false;
    const boundary = during === "effect" ? findBoundary(g, during) : null;
    tell(g, error, during, boundary !== null, boundary?.catcher!.onError);
    if (!boundary) return false;
    logHandled(error);
    boundary.catcher!.take(error);
    boundary.notify();
    return true;
  }

  /** Errors that no boundary took go to whoever asked for the change, or to the browser. */
  private surface(): void {
    if (!this.errors.length) return;
    const [first, ...others] = this.errors;
    this.errors = [];
    for (const error of others) console.error(error);
    markReported(first);
    throw first;
  }

  private finish(): void {
    do {
      this.movables?.settle();
      this.commit();
    } while (this.placement.size || this.effects.length); // a boundary took an error from an effect
  }

  private commit(): void {
    for (const g of this.placement) {
      if (g.disposed || !g.node) continue;
      const nodes: HostNode[] = [];
      collectNodes(g, nodes);
      this.host.place(g.node, nodes);
    }
    this.placement.clear();
    const effects = this.effects;
    this.effects = [];
    const failures: { owner: Group; error: unknown }[] = [];
    withObserver(null, () => {
      for (const { run, owner } of effects) {
        if (import.meta.env.DEV) loopObserver?.effect(owner);
        try {
          run();
        } catch (error) {
          failures.push({ owner, error });
        }
      }
      if (import.meta.env.DEV) loopObserver?.effect(null);
    });
    // One broken effect must not stop the others on the page, so its error waits until they have run.
    for (const { owner, error } of failures) {
      if (wasReported(error)) this.errors.push(error);
      else this.failed(owner, error, "effect");
    }
  }

  dispose(): void {
    this.close();
    this.queue.clear();
    this.host.place(this.root.node!, []);
    this.surface();
  }
}

export const activeCompositions = (): Composition[] => [...compositions];

/** Apply all state changes right now (useful for inputs and tests). */
export const flushSync = (): void => {
  for (const c of [...compositions]) c.flush();
};
