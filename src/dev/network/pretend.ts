/** What this tab pretends. Kept until the tab is closed, so it is still there after a reload, and nobody else gets anything of it. */
import { PRETENDED, PRETEND_HEADER, parseRules, pretendCookie, pretendedFor, type Pretended, type PretendRule } from "./pretend-rules.ts";

const KEY = "compose-typescript:pretend";
/** Long enough for a slow page, also when the stage around it is asked for first. The next page takes it away as soon as it runs. */
const COOKIE_SECONDS = 40;
const MARK = "compose-typescript-pretended";

let isWatched = false;
let known: { text: string | null; rules: PretendRule[] } = { text: null, rules: [] };
const listeners = new Set<() => void>();

const readText = (): string | null => {
  try {
    return sessionStorage.getItem(KEY);
  } catch {
    return known.text; // blocked by the browser; then it only lasts until the next page
  }
};
/** Read anew each time, because the frames of a tab share it. */
export const pretendRules = (): readonly PretendRule[] => {
  const text = readText();
  if (text !== known.text) known = { text, rules: parseRules(text) };
  return known.rules;
};
export const setPretendRules = (rules: readonly PretendRule[]): void => {
  const text = rules.length ? JSON.stringify(rules) : null;
  known = { text, rules: parseRules(text) };
  try {
    if (text) sessionStorage.setItem(KEY, text);
    else sessionStorage.removeItem(KEY);
  } catch {
    // It still counts for this page.
  }
  for (const listener of [...listeners]) listener();
};
/** Returns a function that stops it. */
export const onPretend = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
export const pretendedHere = (url: string): Pretended | null => pretendedFor(pretendRules(), url);

const pagePath = (): string => {
  const { BASE_URL } = import.meta.env;
  return location.pathname.startsWith(BASE_URL) ? `/${location.pathname.slice(BASE_URL.length)}` : location.pathname;
};
/** For the dev server, which makes load() slow or lets it fail. */
export const pretendHeaders = (): Record<string, string> => {
  const rules = pretendRules();
  return rules.length ? { [PRETEND_HEADER]: encodeURIComponent(JSON.stringify(rules)) } : {};
};

/** An error that is only there because somebody wanted to see it. The overlay would cover what they want to look at. */
export const isPretendedFailure = (message: string): boolean => {
  if (!isWatched) return false;
  if (message.includes(PRETENDED)) return true;
  return /^(The server could not load this page|Could not fetch the page data \(HTTP 500\))/.test(message) && pretendedHere(pagePath())?.result === "failed";
};

const setCookie = (value: string, seconds: number): void => {
  document.cookie = `${pretendCookie(location.port)}=${value}; Path=/; Max-Age=${seconds}; SameSite=Strict`;
};
/**
 * A page that the server makes is asked for by the browser itself, which sends no header of ours. So the page that is left puts the rules
 * into a cookie, and the next one takes it away. In "beforeunload", because the browser has already asked when "pagehide" comes. It cannot know whether the tab is going to another page or closing, so another tab may get
 * the cookie. That one finds out here, and loads its page once more.
 */
export const watchPretend = ({ reload = () => location.reload() }: { reload?: () => void } = {}): (() => void) => {
  isWatched = true;
  const clear = (): void => {
    if (document.cookie.includes(`${pretendCookie(location.port)}=`)) setCookie("", 0);
  };
  const leave = (): void => {
    setCookie(encodeURIComponent(JSON.stringify(pretendRules())), COOKIE_SECONDS);
  };
  /** Only then: such a listener can keep a browser from holding on to the page for the back button. */
  const listen = (): void => (pretendRules().length ? addEventListener : removeEventListener)("beforeunload", leave);
  const changed = ({ key }: StorageEvent): void => {
    if (key === KEY) for (const listener of [...listeners]) listener();
  };
  clear();
  listen();
  const unlisten = onPretend(listen);
  addEventListener("pageshow", clear);
  addEventListener("storage", changed);
  if (document.querySelector(`meta[name="${MARK}"]`) && !pretendRules().length) reload();
  return () => {
    isWatched = false;
    unlisten();
    removeEventListener("beforeunload", leave);
    removeEventListener("pageshow", clear);
    removeEventListener("storage", changed);
  };
};
