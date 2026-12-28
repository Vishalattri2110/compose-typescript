/** Where a value is kept: "local" for good, "session" until the tab is closed. */
export type StoragePlace = "local" | "session";

/** All projects of a person on GitHub Pages share one storage, so the folder of the site is part of every key. */
const PREFIX = `stored:${import.meta.env.BASE_URL}:`;
export const keyOf = (name: string): string => PREFIX + name;

const storageOf = (place: StoragePlace): Storage => (place === "local" ? localStorage : sessionStorage);
export const placeOf = (storage: Storage | null): StoragePlace => (attempt("session", (own) => own === storage) ? "session" : "local");

/** Merely touching the storage throws when somebody blocks site data. `undefined` then. */
const attempt = <T>(place: StoragePlace, action: (storage: Storage) => T): T | undefined => {
  try {
    return action(storageOf(place));
  } catch {
    return undefined;
  }
};

export const readText = (place: StoragePlace, name: string): string | null => attempt(place, (storage) => storage.getItem(keyOf(name))) ?? null;
/** false when the browser refuses, or has no room left. */
export const writeText = (place: StoragePlace, name: string, text: string): boolean =>
  attempt(place, (storage) => { storage.setItem(keyOf(name), text); return true; }) ?? false;
export const removeText = (place: StoragePlace, name: string): void => void attempt(place, (storage) => storage.removeItem(keyOf(name)));

/** Everything of this site that was written here, also by pages that are not open. */
export const removeAll = (place: StoragePlace): void => void attempt(place, (storage) => {
  for (const key of Object.keys(storage)) if (key.startsWith(PREFIX)) storage.removeItem(key);
});
