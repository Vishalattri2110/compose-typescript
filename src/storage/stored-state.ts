import { mutableStateOf, withObserver, type MutableState } from "../runtime/state.ts";
import { forgetEntries } from "../saveable/entry-storage.ts";
import { findUnsaveable } from "../saveable/json-value.ts";
import { whenTakenOver } from "../saveable/page-takeover.ts";
import { keyOf, placeOf, readText, removeAll, removeText, takeText, writeText, type StoragePlace } from "./browser-storage.ts";
import { clearMaps } from "./stored-map.ts";
import { fromText, toText, type ReadingOptions } from "./stored-value.ts";

export interface StoredStateOptions<T> extends ReadingOptions<T> {
  /** "session" forgets the value when the tab is closed, and other tabs do not see it. Default: "local" */
  in?: StoragePlace;
  /**
   * The key under which your own code kept this as JSON before, so that nobody loses their choices. It is taken over once, when there is
   * nothing newer, and goes through the same check. Then it is gone.
   */
  oldKey?: string;
}
export interface StoredState<T> extends MutableState<T> {
  /**
   * false while a page with finished HTML is taken over. Until then `value` is the default, as on the server. Always true in an app that
   * renders in the browser.
   */
  readonly isRestored: boolean;
  /** Changes the value starting from the stored one, also when that is not there yet. For effects, and for what counts. */
  update(change: (value: T) => T): void;
  /** Back to the default, and nothing stays in the browser. */
  clear(): void;
}

/** Someone who types or drags changes a value many times. */
const WRITE_DELAY_MS = 100;
/** A module is shared by all visitors on a server, so there nothing is kept. */
const isBrowser = typeof document !== "undefined";

class Stored<T> implements StoredState<T> {
  private readonly state: MutableState<T>;
  private readonly restored = mutableStateOf(false);
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** Set before the stored value was there, which it then replaces. */
  private isChosen = false;

  constructor(private readonly name: string, readonly initial: T, private readonly place: StoragePlace, private options: StoredStateOptions<T>) {
    this.state = mutableStateOf(initial);
    if (isBrowser) whenTakenOver(() => this.restore());
  }

  get value(): T { return this.state.value; }
  set value(next: T) {
    if (!isBrowser) return;
    if (!this.now(this.restored)) this.isChosen = true;
    if (Object.is(next, this.now(this.state))) return;
    this.state.value = next;
    this.writeSoon();
  }
  get isRestored(): boolean { return this.restored.value; }

  update(change: (value: T) => T): void {
    if (isBrowser) whenTakenOver(() => { this.value = change(this.now(this.state)); });
  }
  clear(): void {
    if (!isBrowser) return;
    this.forget();
    removeText(this.place, this.name);
    if (!this.now(this.restored)) this.isChosen = true;
  }

  /** The stored value is gone, by clear() here or in another tab. */
  forget(): void {
    this.stopWriting();
    this.state.value = this.initial;
  }
  /** Takes over what another tab has written, or what is there after the browser brought back a page. */
  read(): void {
    // What was changed here a moment ago is newer.
    if (this.timer === undefined) this.state.value = fromText(readText(this.place, this.name), this.initial, this.options) ?? this.initial;
  }
  private takeOver(): void {
    const { oldKey, version = 1, schema } = this.options;
    if (oldKey === undefined) return;
    const text = takeText(this.place, oldKey);
    if (text === null || readText(this.place, this.name) !== null) return;
    try {
      const value = fromText(toText(JSON.parse(text), version), this.initial, { schema, version });
      if (value !== undefined) writeText(this.place, this.name, toText(value, version));
    } catch { /* Damaged. */ }
  }
  /** Writes at once what waits. */
  flush(): void {
    if (this.timer === undefined) return;
    this.stopWriting();
    const value = this.now(this.state);
    const problem = findUnsaveable(value);
    if (problem) {
      console.error(`storedStateOf("${this.name}") cannot keep this value (${problem}). It can keep what JSON can: plain objects, lists, texts, numbers, true, false, and null.`);
      return;
    }
    if (!writeText(this.place, this.name, toText(value, this.options.version ?? 1)) && import.meta.env.DEV) {
      console.warn(`storedStateOf("${this.name}"): the browser did not store this value, because site data is blocked or there is no room. It counts until the page is closed.`);
    }
  }
  /** Another definition of the same name, for example after an edit in the dev server. */
  describe(options: StoredStateOptions<T>): void { this.options = options; }

  private restore(): void {
    this.takeOver();
    if (!this.isChosen) this.read();
    this.restored.value = true;
  }
  private writeSoon(): void { this.timer ??= setTimeout(() => this.flush(), WRITE_DELAY_MS); }
  private stopWriting(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
  }
  /** Without counting as a read of the composable around it. */
  private now<V>(state: MutableState<V>): V { return withObserver(null, () => state.value); }
}

const known = new Map<string, Stored<any>>();
const inPlace = (place: StoragePlace) => [...known].filter(([id]) => id.startsWith(`${place}:`)).map(([, stored]) => stored);

let isListening = false;
const listen = (): void => {
  if (isListening) return;
  isListening = true;
  const flushAll = () => { for (const stored of known.values()) stored.flush(); };
  addEventListener("storage", ({ key, storageArea }) => {
    const place = placeOf(storageArea);
    // Without a key, everything was cleared.
    if (key === null) for (const stored of inPlace(place)) stored.forget();
    else for (const [id, stored] of known) if (id.startsWith(`${place}:`) && keyOf(id.slice(place.length + 1)) === key) stored.read();
  });
  addEventListener("pagehide", flushAll);
  // Phones may discard a page in the background without ever sending pagehide.
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flushAll(); });
  // A page that comes back from the back/forward cache heard nothing in between.
  addEventListener("pageshow", ({ persisted }) => { if (persisted) for (const stored of known.values()) stored.read(); });
};

/**
 * Like mutableStateOf, but the value is still there after the browser was closed. Closest to DataStore on Android. It needs no
 * composable, so it can live in a file or a ViewModel. The same name gives the same state.
 *
 *   export const reader = storedStateOf("reader", { size: "m", serif: false });
 *
 *   reader.value = { ...reader.value, serif: true };
 *
 * Other tabs follow. When the browser refuses to store something, the value counts until the page is closed. On a server it is always
 * the default.
 *
 * Every script on the page can read what is stored, so keep passwords and tokens out of it.
 */
export const storedStateOf = <T>(name: string, initial: T, options: StoredStateOptions<T> = {}): StoredState<T> => {
  const { in: place = "local" } = options;
  const id = `${place}:${name}`;
  const before = known.get(id) as Stored<T> | undefined;
  if (before) {
    if (import.meta.env.DEV && JSON.stringify(before.initial) !== JSON.stringify(initial)) {
      console.error(`storedStateOf("${name}") is there twice with different defaults. The first one counts. Give one of them another name.`);
    }
    before.describe(options);
    return before;
  }
  const stored = new Stored(name, initial, place, options);
  known.set(id, stored);
  if (isBrowser) listen();
  return stored;
};

/**
 * Forgets every value of storedStateOf() and storedMapOf() on this device, also those of pages that are not open, and what
 * rememberSaveable() kept for the back button. Call it when somebody signs out. States are empty at once, and maps when the promise is done.
 */
export const clearStoredState = async (): Promise<void> => {
  if (!isBrowser) return;
  for (const stored of known.values()) stored.clear();
  removeAll("local");
  removeAll("session");
  forgetEntries();
  await clearMaps();
};
