/** Addresses for middleware: "/account/**" is /account and everything below, "/shops/*" is one part, and "/about" only itself. */
const partsOf = (path: string): string[] => path.split("/").filter(Boolean);

export const checkPattern = (pattern: string): string => {
  const parts = partsOf(pattern);
  if (!pattern.startsWith("/") || parts.some((part, i) => part.includes("*") && part !== "*" && !(part === "**" && i === parts.length - 1))) {
    throw new Error(`Middleware cannot be on "${pattern}". Begin with "/". A star stands for one whole part, and "/**" at the end for everything below.`);
  }
  return pattern;
};

/** `isSame` compares a part of the pattern that is not a star. */
const fits = (pattern: string, parts: readonly string[], isSame: (own: string, part: string) => boolean): boolean => {
  const own = partsOf(pattern);
  const isOpen = own.at(-1) === "**";
  if (isOpen) own.pop();
  if (isOpen ? parts.length < own.length : parts.length !== own.length) return false;
  return own.every((name, i) => name === "*" || isSame(name, parts[i]));
};

const decoded = (part: string): string => {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
};
/** An address can be written in several ways. What only looks different is covered too. */
export const covers = (pattern: string, path: string): boolean => fits(pattern, partsOf(path), (name, part) => name === part || name === decoded(part));
/** Whether an address of this page, such as "/account/[id]", can be covered. "/docs/[...slug]" has addresses of any length. */
export const mayCover = (pattern: string, page: string): boolean => {
  const parts = partsOf(page);
  if (parts.at(-1)?.startsWith("[...")) while (parts.length < partsOf(pattern).length) parts.push("[more]");
  return fits(pattern, parts, (name, part) => name === part || part.startsWith("["));
};
