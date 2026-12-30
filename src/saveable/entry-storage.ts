import type { SavedValues } from "./registry.ts";

const PREFIX = "compose-typescript:entry:";
/** The browser allows about 5 million characters for the whole site, and the app needs room too. */
const MAX_CHARACTERS = 1_000_000;
const MAX_ENTRIES = 50;

/** Ids start with the time, so sorting them gives the oldest first. */
export const newEntryId = (): string =>
  Date.now().toString(36).padStart(9, "0") + Math.random().toString(36).slice(2, 8);

interface Saved {
  values: SavedValues;
  /** Where the page was scrolled to when it was left. */
  scroll?: number;
}

/** Values saved per history entry. Falls back to memory when the browser refuses storage, and then a reload loses them. */
export class EntryStorage {
  private readonly memory = new Map<string, string>();

  /** `version` identifies the build: keys come from positions in the code, so another build must not read them. */
  constructor(private readonly version: string) {}

  read(id: string): Saved {
    const text = this.memory.get(id) ?? attempt((storage) => storage.getItem(PREFIX + id));
    if (!text) return { values: {} };
    try {
      const { version, values, scroll } = JSON.parse(text) as Saved & { version: string };
      return { values: version === this.version ? values : {}, scroll };
    } catch {
      return { values: {} };
    }
  }

  /** Returns false when the browser refused it, so it is gone once the page is left. */
  write(id: string, values: SavedValues, scroll?: number): boolean {
    if (!Object.keys(values).length && scroll === undefined) return this.remove(id), true;
    const text = JSON.stringify({ version: this.version, values, scroll });
    if (text.length > MAX_CHARACTERS) {
      if (import.meta.env.DEV) {
        console.error(`rememberSaveable: this page holds ${text.length} characters, above the limit of ${MAX_CHARACTERS}, so nothing was saved. Save only the id, not all of the data.`);
      }
      return this.write(id, {}, scroll);
    }
    this.memory.delete(id);
    const stored = attempt((storage) => {
      storage.removeItem(PREFIX + id);
      const others = Object.keys(storage).filter((key) => key.startsWith(PREFIX)).sort();
      while (others.length >= MAX_ENTRIES) storage.removeItem(others.shift()!);
      for (;;) {
        try {
          storage.setItem(PREFIX + id, text);
          return true;
        } catch {
          // Full: give up the oldest pages first.
          const oldest = others.shift();
          if (!oldest) return false;
          storage.removeItem(oldest);
        }
      }
    });
    if (!stored) this.memory.set(id, text);
    return stored === true;
  }

  clear(): void { this.memory.clear(); }

  remove(id: string): void {
    this.memory.delete(id);
    attempt((storage) => storage.removeItem(PREFIX + id));
  }
}

const forgetting = new Set<() => void>();
/** `forget` is called when somebody signs out. */
export const onForgetEntries = (forget: () => void): void => { forgetting.add(forget); };
/** What was typed and where people were, on every page of this visit. The next person in this tab must not get it with the back button. */
export const forgetEntries = (): void => {
  for (const forget of forgetting) forget();
  attempt((storage) => { for (const key of Object.keys(storage)) if (key.startsWith(PREFIX)) storage.removeItem(key); });
};

/** Merely touching sessionStorage throws when the user blocks site data. */
const attempt = <T>(action: (storage: Storage) => T): T | null => {
  try {
    return action(sessionStorage);
  } catch {
    return null;
  }
};
