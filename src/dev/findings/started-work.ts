/**
 * What goes on by itself after somebody started it: timers, frames, listeners at things that stay, requests, and connections. For
 * each it is known who started it, so it shows when that one is gone and the work is not.
 *
 * Browsers do not list any of this. The functions that start it are replaced by ones that note it first and then do the same.
 */
import { runningGroup, type Group } from "../../runtime/composer.ts";
import { makerOf } from "../../runtime/failures.ts";
import { isEffect } from "../panel/composables.ts";
import { watchRuntime } from "../runtime-watch.ts";

/** Something that a person did. Everything that follows from it carries it along. */
export interface UserEvent {
  id: number;
  type: string;
  /** What it happened to, in words. */
  target: string;
  at: number;
}
export interface Origin {
  owner: WeakRef<Group> | null;
  /** Differs for every composable, and for every start of the same effect. */
  ownerId: string | null;
  ownerName: string | null;
  /** Null when nobody pressed anything. */
  event: UserEvent | null;
  /** How often work has started itself again since its owner is gone. */
  rounds: number;
}
export type WorkKind = "interval" | "timer" | "frame" | "listener" | "request" | "connection";
export interface StartedWork extends Origin {
  kind: WorkKind;
  /** "resize" for a listener, the address for a request. */
  detail: string;
  /** Its stack leads to the line. Browsers only write it down when it is asked for. */
  error: Error;
  /** The entry of the history that was on the screen. */
  visit: string;
  isGoingOn(): boolean;
}
export interface StartedWorkWatch {
  readonly all: ReadonlySet<StartedWork>;
  /** Who is at work right now, also after an `await`. */
  origin(): Origin;
  /** Whoever started it is gone, or was an effect that has started again since. False when nobody knows who it was. */
  isOver(work: StartedWork): boolean;
  /** What was noted so far is of no interest anymore. */
  forget(): void;
  /** Puts back the functions of the browser. */
  stop(): void;
}

const FRAMES = 40;
const errorHere = (): Error => {
  const limits = Error as { stackTraceLimit?: number };
  const before = limits.stackTraceLimit;
  limits.stackTraceLimit = FRAMES;
  const error = new Error();
  limits.stackTraceLimit = before;
  return error;
};

export const NOBODY: Origin = { owner: null, ownerId: null, ownerName: null, event: null, rounds: 0 };
export const visitNow = (): string => (history.state as { entry?: { id?: string } } | null)?.entry?.id ?? location.pathname;
/** False for somebody who is not known. */
export const isOwnerGone = ({ owner }: Origin): boolean => owner !== null && (owner.deref()?.disposed ?? true);

const AROUND = /^(?!Element$|CompositionLocalProvider$|.*Effect$)[A-Z]/;
const nameAround = (from: Group): string | null => {
  for (let g: Group | null = from; g; g = g.parent) if (g.restartable && AROUND.test(g.fn?.name ?? "")) return g.fn!.name;
  return null;
};

const USER_EVENTS = new Set(["click", "dblclick", "contextmenu", "keydown", "keyup", "input", "change", "submit", "pointerdown", "pointerup", "mousedown", "mouseup", "touchstart", "touchend", "paste", "drop", "popstate"]);
const MAX_LABEL = 40;
const describeTarget = (target: EventTarget | null): string => {
  if (typeof Element !== "function" || !(target instanceof Element)) return "";
  const at = target.closest("button, a, input, select, textarea, label, [role]") ?? target;
  // What somebody typed is nobody's business, so a field is called by its name.
  const isField = /^(input|select|textarea)$/.test(at.localName);
  const label = at.getAttribute("aria-label") ?? (isField ? ((at as HTMLInputElement).labels?.[0]?.textContent ?? at.getAttribute("name")) : at.textContent);
  const text = (label ?? "").replace(/\s+/g, " ").trim();
  return text ? `“${text.length > MAX_LABEL ? `${text.slice(0, MAX_LABEL)}…` : text}”` : `<${at.localName}>`;
};

/** Of a WebSocket. An EventSource has no such state, and the same number says that it is closed. */
const CLOSING = 2;
type AnyFunction = (...args: any[]) => any;
type Key = PropertyKey;
/** Whatever is put in place is taken away again, unless somebody else has put theirs on top. */
const createReplacements = () => {
  const undo: (() => void)[] = [];
  return {
    put(on: object, name: Key, make: (original: any) => unknown): void {
      const holder = on as Record<Key, unknown>;
      const original = holder[name];
      if (typeof original !== "function") return;
      const isOwn = Object.hasOwn(on, name);
      const replaced = (holder[name] = make(original));
      undo.push(() => {
        if (holder[name] !== replaced) return;
        if (isOwn) holder[name] = original;
        else delete holder[name];
      });
    },
    takeAway: () => { for (const each of undo.splice(0).reverse()) each(); },
  };
};

/** A listener on an element goes with the element. These stay for as long as the tab does. */
const isLasting = (target: unknown): boolean =>
  target === window || target === document || target === document.documentElement || target === document.body || target === window.visualViewport ||
  target === screen.orientation || target === navigator.mediaDevices || target === navigator.serviceWorker || (typeof MediaQueryList === "function" && target instanceof MediaQueryList);
const nameOfTarget = (target: unknown): string =>
  target === window ? "window" : target === document ? "document" : target === document.body ? "body" : (Object.getPrototypeOf(target) as { constructor: { name: string } }).constructor.name;

const addressOf = (input: unknown): string => {
  const text = typeof input === "string" ? input : input instanceof URL ? input.href : String((input as Request | undefined)?.url ?? "");
  try {
    const { origin, host, pathname } = new URL(text, location.href);
    return origin === location.origin ? pathname : host + pathname;
  } catch {
    return text;
  }
};

export const watchStartedWork = (): StartedWorkWatch => {
  const all = new Set<StartedWork>();
  const page = globalThis as unknown as Record<string, AnyFunction>;
  const replacements = createReplacements();
  let effect: { owner: Group; turn: number } | null = null;
  let turns = 0;
  const latestTurn = new WeakMap<Group, number>();

  /** Who started the callback that runs now. */
  let passed = NOBODY;
  let waiting = 0;
  const { port1, port2 } = new MessageChannel();
  // A message comes after every promise that the callback has settled.
  port1.onmessage = () => { if (!--waiting) passed = NOBODY; };
  // Node would wait for more messages and never end.
  for (const port of [port1, port2]) (port as { unref?: () => void }).unref?.();
  const enter = (origin: Origin): void => {
    passed = isOwnerGone(origin) ? { ...origin, rounds: origin.rounds + 1 } : origin;
    waiting++;
    port2.postMessage(null);
  };

  const events = new WeakMap<Event, UserEvent>();
  let nextEvent = 0;
  const noteOf = (event: Event): UserEvent => {
    let note = events.get(event);
    if (!note) events.set(event, (note = { id: nextEvent++, type: event.type, target: describeTarget(event.target), at: performance.now() }));
    return note;
  };
  const originOf = (g: Group, turn: number | string, event: UserEvent | null): Origin =>
    ({ owner: new WeakRef(g), ownerId: `${g.order}:${turn}`, ownerName: nameAround(g), event, rounds: 0 });
  const origin = (): Origin => {
    const event = globalThis.event as Event | undefined;
    const note = event && USER_EVENTS.has(event.type) ? noteOf(event) : passed.event;
    const composing = runningGroup();
    if (composing) return originOf(composing, "composing", note);
    if (effect) return originOf(effect.owner, effect.turn, note);
    if (note === passed.event) return passed;
    const maker = event!.currentTarget instanceof Element ? makerOf(event!.currentTarget) : undefined;
    return maker ? originOf(maker, `event${note!.id}`, note) : { ...NOBODY, event: note };
  };

  const add = (kind: WorkKind, detail: string, isGoingOn?: () => boolean): StartedWork => {
    const work: StartedWork = { ...origin(), kind, detail, error: errorHere(), visit: visitNow(), isGoingOn: isGoingOn ?? (() => all.has(work)) };
    all.add(work);
    return work;
  };

  // The numbers of timers and of frames are counted separately.
  const watchTimers = (kind: WorkKind, start: string): Map<unknown, StartedWork> => {
    const running = new Map<unknown, StartedWork>();
    replacements.put(page, start, (original: AnyFunction) => (callback: unknown, ...rest: unknown[]): unknown => {
      if (typeof callback !== "function") return original.call(globalThis, callback, ...rest);
      const work = add(kind, typeof rest[0] === "number" ? `${rest[0]} ms` : "");
      const id: unknown = original.call(globalThis, (...args: unknown[]) => {
        if (kind !== "interval") end(running, id);
        enter(work);
        return (callback as AnyFunction)(...args);
      }, ...rest);
      running.set(id, work);
      return id;
    });
    return running;
  };
  const end = (running: Map<unknown, StartedWork>, id: unknown): void => {
    const work = running.get(id);
    if (!work) return;
    running.delete(id);
    all.delete(work);
  };
  const [intervals, timers, frames] = [watchTimers("interval", "setInterval"), watchTimers("timer", "setTimeout"), watchTimers("frame", "requestAnimationFrame")];
  for (const [name, lists] of [["clearInterval", [intervals, timers]], ["clearTimeout", [intervals, timers]], ["cancelAnimationFrame", [frames]]] as const) {
    replacements.put(page, name, (original: AnyFunction) => (id: unknown): unknown => {
      for (const running of lists) end(running, id);
      return original.call(globalThis, id);
    });
  }

  interface Listening { type: string; listener: unknown; isCapture: boolean; work: StartedWork }
  const listening = new WeakMap<object, Listening[]>();
  const isCapture = (options: unknown): boolean => (typeof options === "object" && options ? Boolean((options as AddEventListenerOptions).capture) : Boolean(options));
  const forgetListener = (target: object, type: string, listener: unknown, capture: boolean): void => {
    const list = listening.get(target);
    const at = list?.findIndex((each) => each.type === type && each.listener === listener && each.isCapture === capture) ?? -1;
    if (at >= 0) all.delete(list!.splice(at, 1)[0].work);
  };
  // The window of a simulated browser has functions of its own, which do not come from there.
  for (const target of Object.hasOwn(globalThis, "addEventListener") ? [EventTarget.prototype, page] : [EventTarget.prototype]) {
    replacements.put(target, "addEventListener", (original: AnyFunction) => function (this: unknown, type: string, listener: unknown, options?: unknown): void {
      const to = (this ?? globalThis) as EventTarget;
      original.call(to, type, listener, options);
      if (!listener || !isLasting(to)) return;
      const { once = false, signal } = typeof options === "object" && options ? (options as AddEventListenerOptions) : {};
      const capture = isCapture(options);
      if (signal?.aborted || listening.get(to)?.some((each) => each.type === type && each.listener === listener && each.isCapture === capture)) return;
      const work = add("listener", `"${type}" of ${nameOfTarget(to)}`);
      listening.set(to, [...(listening.get(to) ?? []), { type, listener, isCapture: capture, work }]);
      const forget = (): void => forgetListener(to, type, listener, capture);
      signal?.addEventListener("abort", forget, { once: true });
      if (once) original.call(to, type, forget, { once, signal, capture });
    });
    replacements.put(target, "removeEventListener", (original: AnyFunction) => function (this: unknown, type: string, listener: unknown, options?: unknown): void {
      const to = (this ?? globalThis) as EventTarget;
      original.call(to, type, listener, options);
      if (listener) forgetListener(to, type, listener, isCapture(options));
    });
  }

  replacements.put(page, "fetch", (original: AnyFunction) => (input: unknown, init?: RequestInit): Promise<unknown> => {
    const from = origin();
    const method = (init?.method ?? (input as Partial<Request> | undefined)?.method ?? "GET").toUpperCase();
    // Whoever saves something and goes on wants that to be finished.
    const work = method === "GET" ? add("request", addressOf(input)) : null;
    const settled = (): void => {
      if (work) all.delete(work);
      enter(from);
    };
    return (original.call(globalThis, input, init) as Promise<unknown>).then((response) => {
      settled();
      return response;
    }, (error: unknown) => {
      settled();
      throw error;
    });
  });

  for (const name of ["WebSocket", "EventSource"]) {
    replacements.put(page, name, (Original: new (...args: unknown[]) => WebSocket | EventSource) => new Proxy(Original, {
      construct(target, args, newTarget) {
        const connection = Reflect.construct(target, args, newTarget) as WebSocket | EventSource;
        const known = new WeakRef(connection);
        add("connection", addressOf(args[0]), () => (known.deref()?.readyState ?? CLOSING) < CLOSING);
        return connection;
      },
    }));
  }

  const unwatch = watchRuntime({
    isNeeded: true,
    effect(owner) {
      effect = owner && { owner, turn: ++turns };
      if (owner) latestTurn.set(owner, turns);
    },
  });
  return {
    all,
    origin,
    isOver(work) {
      if (isOwnerGone(work)) return true;
      const owner = work.owner?.deref();
      // One element can have several modifiers, and each of them is started on its own.
      return owner !== undefined && isEffect(owner) && work.ownerId !== `${owner.order}:${latestTurn.get(owner)}`;
    },
    forget: () => all.clear(),
    stop() {
      unwatch();
      replacements.takeAway();
      all.clear();
      port1.close();
    },
  };
};
