/** Covers secrets before anything is shown, and before the dev server sends anything to the panel. */
import { plainText } from "../../log/plain.ts";
import { isSecretName } from "../../log/secret-names.ts";

export const COVERED = "[covered]";
/** Next to those of the log. Here they only cost a look at the code when they cover too much. */
const MORE_NAMES = new Set(["key", "keys", "session", "sid", "auth", "sig", "signature", "csrf", "xsrf"]);
const wordsOf = (name: string): string[] => name.replace(/(\p{Ll}|\p{N})(\p{Lu})/gu, "$1 $2").toLowerCase().split(/[^\p{L}\p{N}]+/u);
export const isCovered = (name: string): boolean => isSecretName(name) || MORE_NAMES.has(name.toLowerCase()) || wordsOf(name).some((word) => MORE_NAMES.has(word));

const MAX_TEXT = 1000;
const MAX_ITEMS = 200;
const MAX_DEPTH = 12;

/** Also a secret in the middle of a sentence, or in an address. */
export const coverText = (text: string): string => {
  const cut = text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}… (${text.length} characters)` : text;
  return plainText(cut).replaceAll("[hidden]", COVERED);
};

/** A copy of a JSON value, without the values of fields that sound like a secret. */
export const cover = (value: unknown, depth = 0): unknown => {
  if (typeof value === "string") return coverText(value);
  if (typeof value !== "object" || value === null) return value;
  if (depth >= MAX_DEPTH) return "…";
  if (Array.isArray(value)) {
    const items = value.slice(0, MAX_ITEMS).map((item) => cover(item, depth + 1));
    return value.length > MAX_ITEMS ? [...items, `… ${value.length - MAX_ITEMS} more`] : items;
  }
  return Object.fromEntries(Object.entries(value).map(([name, part]) => [name, part !== null && typeof part !== "boolean" && isCovered(name) ? COVERED : cover(part, depth + 1)]));
};

/** The same for a text that may be JSON or a form. Undefined when it is too long to be read as a whole. */
export const coverBody = (text: string, max = 64_000): unknown => {
  if (text.length > max) return undefined;
  try {
    return cover(JSON.parse(text));
  } catch {
    return /^[^\s=&]+=[^\s]*$/.test(text) ? coverQuery(text) : coverText(text);
  }
};

const decode = (text: string): string => {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
};
/** "a=1&token=x". Not with URLSearchParams, which would write everything else in another way. */
export const coverQuery = (query: string): string =>
  query.split("&").map((part) => {
    const [name] = part.split("=");
    return part.length > name.length + 1 && isCovered(decode(name)) ? `${name}=${COVERED}` : part;
  }).join("&");

/** An address without its password, and without secrets in the query. What comes after "#" never leaves the browser. */
export const coverUrl = (url: string): string => {
  const [address] = url.split("#");
  const at = address.indexOf("?");
  const path = (at < 0 ? address : address.slice(0, at)).replace(/^(\w+:\/\/)[^/@]*@/, `$1${COVERED}@`);
  return at < 0 ? path : `${path}?${coverQuery(address.slice(at + 1))}`;
};

export const coverHeaders = (headers: Iterable<readonly [string, string]>): Record<string, string> =>
  Object.fromEntries([...headers].map(([name, value]) => [name, isCovered(name) ? COVERED : coverText(value)]));
