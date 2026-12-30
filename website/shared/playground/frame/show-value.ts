/** A value as text, in the way of the console of a browser. Nothing in here may fail or take long: the value is of anybody. */
const MAX_DEPTH = 3;
const MAX_ITEMS = 50;
const MAX_LENGTH = 4000;

const nameOf = (value: object): string => {
  const name = Object.getPrototypeOf(value)?.constructor?.name;
  return typeof name === "string" && name !== "Object" && name !== "Array" ? `${name} ` : "";
};
const listed = (items: string[], count: number, [open, close]: string): string => {
  if (!items.length) return `${open}${close}`;
  const all = [...items, ...(count > items.length ? [`${count - items.length} more`] : [])].join(", ");
  return open === "[" ? `[${all}]` : `{ ${all} }`;
};

const show = (value: unknown, depth: number, around: readonly object[]): string => {
  if (typeof value === "string") return depth ? JSON.stringify(value) : value;
  if (typeof value === "bigint") return `${value}n`;
  if (typeof value === "function") return `function ${value.name || "(without a name)"}`;
  if (typeof value !== "object" || value === null) return String(value);
  if (value instanceof Error) return `${value.name}: ${value.message}`;
  if (value instanceof Date || value instanceof RegExp) return String(value);
  if (value instanceof Element) return `<${value.localName}>`;
  if (around.includes(value)) return "(itself)";
  if (depth >= MAX_DEPTH) return Array.isArray(value) ? "[...]" : "{...}";
  const inner = (item: unknown) => show(item, depth + 1, [...around, value]);
  if (Array.isArray(value)) return listed(value.slice(0, MAX_ITEMS).map(inner), value.length, "[]");
  if (value instanceof Map) return `${nameOf(value)}${listed([...value].slice(0, MAX_ITEMS).map(([key, item]) => `${inner(key)} => ${inner(item)}`), value.size, "{}")}`;
  if (value instanceof Set) return `${nameOf(value)}${listed([...value].slice(0, MAX_ITEMS).map(inner), value.size, "{}")}`;
  const keys = Object.keys(value);
  return `${nameOf(value)}${listed(keys.slice(0, MAX_ITEMS).map((key) => `${key}: ${inner((value as Record<string, unknown>)[key])}`), keys.length, "{}")}`;
};

export const showValue = (value: unknown): string => {
  try {
    return show(value, 0, []).slice(0, MAX_LENGTH);
  } catch {
    return "(cannot be shown)";
  }
};
export const showValues = (values: readonly unknown[]): string => values.map(showValue).join(" ").slice(0, MAX_LENGTH);
