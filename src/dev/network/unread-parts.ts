/**
 * Finds out which parts of the data of a page nobody reads. Every field starts as a getter, and becomes an ordinary field again when it is
 * read for the first time. Unlike with a Proxy, the objects stay what they are: they can be compared, copied, spread, stored, and sent to a
 * worker. All of that counts as reading, so a part that is called unread may be needed after all, but only later or by nobody so far.
 */

/** Of a list. The first ones are those that are on the page, and they have the same fields as the rest. */
const MAX_ITEMS = 10;
const MAX_FIELDS = 3000;

export interface PartsTrace {
  /** By path, such as "posts[].body". */
  readonly fields: ReadonlyMap<string, boolean>;
  /** Without the parts of something that is unread itself. */
  unread(): string[];
}

const hidden = new WeakMap<object, () => unknown>();
/** What a getter of this file will give, without reading it. Tools that show a value need it. */
export const valueBehind = (getter: (() => unknown) | undefined): { value: unknown } | null => {
  const peek = getter && hidden.get(getter);
  return peek ? { value: peek() } : null;
};

const parentOf = (path: string): string => path.replace(/(\[\])*(\.|^)[^.]*$/, "");

export const traceParts = (root: unknown): PartsTrace => {
  const fields = new Map<string, boolean>();
  let left = MAX_FIELDS;
  const visit = (value: unknown, path: string): void => {
    if (typeof value !== "object" || value === null) return;
    if (Array.isArray(value)) {
      for (const item of value.slice(0, MAX_ITEMS)) visit(item, `${path}[]`);
      return;
    }
    const object = value as Record<string, unknown>;
    for (const name of Object.keys(object)) {
      if (left-- <= 0) return;
      const own = path ? `${path}.${name}` : name;
      if (!fields.has(own)) fields.set(own, false);
      const part = object[name];
      visit(part, own);
      const settle = (next: unknown): void => {
        try {
          Object.defineProperty(object, name, { value: next, writable: true, enumerable: true, configurable: true });
        } catch {
          // Frozen in the meantime. The getter goes on giving the same.
        }
      };
      const get = (): unknown => {
        fields.set(own, true);
        settle(part);
        return part;
      };
      hidden.set(get, () => part);
      Object.defineProperty(object, name, { get, set: settle, enumerable: true, configurable: true });
    }
  };
  visit(root, "");
  return {
    fields,
    unread: () => [...fields].filter(([path, isRead]) => !isRead && !(fields.get(parentOf(path)) === false)).map(([path]) => path),
  };
};

const bytes = (value: unknown): number => new TextEncoder().encode(JSON.stringify(value)?.replace(/</g, "\\u003c") ?? "").length;
/** How much of the HTML every part takes, with its name. All items of a list together. */
export const partSizes = (root: unknown): Map<string, number> => {
  const sizes = new Map<string, number>();
  const visit = (value: unknown, path: string): void => {
    if (typeof value !== "object" || value === null) return;
    if (Array.isArray(value)) return value.forEach((item) => visit(item, `${path}[]`));
    for (const [name, part] of Object.entries(value)) {
      const own = path ? `${path}.${name}` : name;
      sizes.set(own, (sizes.get(own) ?? 0) + bytes(name) + bytes(part) + 2);
      visit(part, own);
    }
  };
  visit(root, "");
  return sizes;
};
export const sizeOf = bytes;
