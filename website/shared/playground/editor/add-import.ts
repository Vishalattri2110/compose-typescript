export interface Insertion { from: number; insert: string }

const LISTS = /^import\s*\{([^}]*)\}\s*from\s*["']([^"']+)["'];?/gm;
const nameOf = (specifier: string): string => specifier.replace(/^type\s+/, "").split(/\s+as\s+/).at(-1)!.trim();

/** The modules that names of this program come from. */
export const importedNames = (code: string): Map<string, string> => {
  const found = new Map<string, string>();
  for (const [, list, from] of code.matchAll(LISTS)) for (const specifier of list.split(",")) if (specifier.trim()) found.set(nameOf(specifier.trim()), from);
  return found;
};

/** Where to write what, so that `name` is imported. null when it is there already. */
export const addImport = (code: string, name: string, from: string): Insertion | null => {
  if (importedNames(code).has(name)) return null;
  const lists = [...code.matchAll(LISTS)];
  const own = lists.find((match) => match[2] === from);
  if (own) {
    const list = own[1].trimEnd();
    const hasLines = list.includes("\n");
    const isEmpty = !list.trim();
    const at = own.index + own[0].indexOf("{") + 1 + list.length;
    const separator = isEmpty || list.endsWith(",") ? "" : ",";
    return { from: at, insert: `${separator}${hasLines ? "\n  " : " "}${name}${hasLines && list.endsWith(",") ? "," : ""}` };
  }
  const last = lists.at(-1);
  const line = `import { ${name} } from "${from}";`;
  return last ? { from: last.index + last[0].length, insert: `\n${line}` } : { from: 0, insert: `${line}\n${code.trim() ? "\n" : ""}` };
};
