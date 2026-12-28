import { plainPath } from "./form-data.ts";
import { segmentsOf } from "./form-path.ts";

/** Says which of the forms of a page was sent. No field can have this name. */
export const ACTION_FIELD = "$action";

interface Sent {
  own: (string | File)[];
  inside: Map<string, Sent>;
}
const emptySent = (): Sent => ({ own: [], inside: new Map() });
const isGroup = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && Object.getPrototypeOf(value) === Object.prototype;
/** What a file field sends when nothing was chosen. */
const isNoFile = (value: string | File): boolean => typeof value !== "string" && value.name === "" && value.size === 0;

const oneOf = (sent: Sent | undefined, like: unknown): unknown => {
  const value = sent?.own.at(-1);
  // A checkbox that is off sends nothing.
  if (typeof like === "boolean") return value !== undefined && value !== "";
  if (value === undefined) return like;
  if (typeof like === "number") return typeof value === "string" && value.trim() ? Number(value) : NaN;
  if (typeof like === "string") return typeof value === "string" ? value.replace(/\r\n?/g, "\n") : like;
  // Nothing is known about it, or it is a file.
  if (like === null || like === undefined || like instanceof Blob) return value === "" || isNoFile(value) ? null : value;
  return like;
};

/** Never more, and never of another kind, than what the form begins with. Items of a list that begins empty are taken as they come. */
const fitted = (sent: Sent | undefined, like: unknown): unknown => {
  if (Array.isArray(like)) {
    const places = [...(sent?.inside.keys() ?? [])].filter((name) => /^\d+$/.test(name)).sort((a, b) => Number(a) - Number(b));
    if (places.length) return places.map((name) => fitted(sent!.inside.get(name), like[0]));
    return (sent?.own ?? []).filter((value) => value !== "" && !isNoFile(value)).map((value) => oneOf({ ...emptySent(), own: [value] }, like[0]));
  }
  if (isGroup(like)) return Object.fromEntries(Object.keys(like).map((name) => [name, fitted(sent?.inside.get(name), like[name])]));
  if ((like === undefined || like === null) && sent?.inside.size) return Object.fromEntries([...sent.inside].map(([name, part]) => [name, fitted(part, undefined)]));
  return oneOf(sent, like);
};

/** Makes values out of what a browser sends, which is only names and texts. `initial` says what they are. */
export const readSentValues = <T>(data: FormData, initial: T): T => {
  const all = emptySent();
  for (const [name, value] of data) {
    if (name === ACTION_FIELD) continue;
    let at = all;
    for (const segment of segmentsOf(plainPath(name)).slice(0, 8)) {
      if (!at.inside.has(segment)) at.inside.set(segment, emptySent());
      at = at.inside.get(segment)!;
    }
    at.own.push(value);
  }
  return fitted(all, initial) as T;
};

/** The same as a browser would send without a script, so the server has one way to read a form. */
export const toFormData = (action: string, values: unknown): FormData => {
  const data = new FormData();
  data.set(ACTION_FIELD, action);
  const add = (name: string, value: unknown): void => {
    if (value === undefined || value === false) return;
    if (value === null) data.append(name, "");
    else if (value instanceof Blob) data.append(name, value);
    else if (Array.isArray(value)) value.forEach((item, i) => add(isGroup(item) ? `${name}.${i}` : name, item));
    else if (isGroup(value)) for (const [part, inner] of Object.entries(value)) add(name ? `${name}.${part}` : part, inner);
    else data.append(name, value === true ? "on" : String(value));
  };
  add("", values);
  return data;
};
