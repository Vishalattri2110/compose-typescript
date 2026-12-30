import type { StandardSchema } from "../forms/standard-schema.ts";

export interface ReadingOptions<T> {
  /**
   * Checks what was stored: a function that gives back the value or `undefined`, or a schema of any library that follows Standard Schema.
   * It has to answer at once. Without one, the value has to be of the same kind as the default, and an object gets what is missing in
   * it from there.
   */
  schema?: StandardSchema<any, T> | ((stored: unknown) => T | undefined);
  /** Of the shape of the value. Raise it when old values no longer fit. Default: 1 */
  version?: number;
  /** Makes a value of now out of one from an older version. `undefined` starts with the default. Without it, old values are dropped. */
  migrate?: (old: any, from: number) => T | undefined;
  /** Forget the value when it has not been changed for this long. */
  expiresAfterMillis?: number;
}
interface Written {
  value: unknown;
  version: number;
  at: number;
}

const isPlain = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
/** Null says nothing about what else a value can be. */
const isSameKind = (value: unknown, like: unknown): boolean =>
  value === null || like === null || (typeof value === typeof like && Array.isArray(value) === Array.isArray(like));

const fitted = (value: unknown, like: unknown): unknown => {
  if (value === undefined || !isSameKind(value, like)) return undefined;
  if (!isPlain(value) || !isPlain(like)) return value;
  const wrong = Object.keys(like).filter((name) => value[name] === undefined || !isSameKind(value[name], like[name]));
  return { ...like, ...value, ...Object.fromEntries(wrong.map((name) => [name, like[name]])) };
};

const checked = <T>(value: unknown, initial: T, schema: ReadingOptions<T>["schema"]): T | undefined => {
  if (!schema) return fitted(value, initial) as T | undefined;
  // Some libraries make schemas that can be called.
  if (!("~standard" in schema)) return schema(value);
  const result = schema["~standard"].validate(value);
  if (result instanceof Promise) {
    result.catch(() => {});
    throw new Error("storedStateOf() needs a schema that answers at once, without a promise.");
  }
  return result.issues ? undefined : result.value;
};

export const toText = (value: unknown, version: number): string => JSON.stringify({ value, version, at: Date.now() } satisfies Written);

/** Undefined for nothing, for what is too old, and for what does not fit. */
export const fromText = <T>(text: string | null, initial: T, { schema, version = 1, migrate, expiresAfterMillis }: ReadingOptions<T>): T | undefined => {
  if (text === null) return undefined;
  let written: Written;
  try {
    written = JSON.parse(text) as Written;
  } catch {
    return undefined;
  }
  if (!isPlain(written) || typeof written.version !== "number") return undefined;
  if (expiresAfterMillis !== undefined && Date.now() - written.at > expiresAfterMillis) return undefined;
  // A newer one was written by a tab that already has the next version of the app.
  if (written.version > version) return undefined;
  const value = written.version === version ? written.value : migrate?.(written.value, written.version);
  return value === undefined ? undefined : checked(value, initial, schema);
};
