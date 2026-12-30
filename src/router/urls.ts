/** The site can live in a subfolder through the Vite `base` option, e.g. "/repo-name/". */
const BASE = import.meta.env.BASE_URL.replace(/\/+$/, "");

export const withBase = (path: string): string => `${BASE}${path}`;
export const stripBase = (pathname: string): string =>
  BASE && (pathname === BASE || pathname.startsWith(`${BASE}/`)) ? pathname.slice(BASE.length) || "/" : pathname;

/** Browsers skip spaces and control characters at the start of an address, and tabs and line breaks anywhere in it. */
export const isScriptAddress = (href: string): boolean => /^javascript:/i.test(href.replace(/[\u0000-\u0020]/g, ""));

/**
 * For addresses that may come from people. null when it would run a script: the element then has no address, so one bad entry in a list does
 * not take the page from everybody else. While developing it is an error.
 */
export const safeAddress = (address: string, what: string): string | null => {
  if (!isScriptAddress(address)) return address;
  const problem = `${what} does not accept a javascript: address`;
  if (import.meta.env.DEV) throw new Error(problem);
  console.error(problem);
  return null;
};

/** URL of a file in the public folder, e.g. publicUrl("/images/logo.svg"). */
export const publicUrl = withBase;
