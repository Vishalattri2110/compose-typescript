/** What can be pretended, and for which addresses. The dev server uses this file too, so it knows nothing of the browser. */
export type PretendKind = "slow" | "offline" | "failed" | "empty";
export interface PretendRule {
  kind: PretendKind;
  /** A path such as "/api/news", or a whole address of another website. "*" stands for anything. null: every request. */
  address: string | null;
  /** For "slow". */
  ms?: number;
}
/** What all rules together mean for one request. */
export interface Pretended {
  ms: number;
  result: Exclude<PretendKind, "slow"> | null;
}

export const PRETEND_HEADER = "x-compose-typescript-pretend";
/** Cookies are the same for every port of a computer, and several dev servers may run there. */
export const pretendCookie = (port: string): string => `compose-typescript-pretend-${port || "0"}`;
/** What an error says that was made on purpose. */
export const PRETENDED = "Pretended by the developer panel";

const KINDS: readonly PretendKind[] = ["offline", "failed", "empty", "slow"];
const MAX_MS = 20_000;
const MAX_RULES = 20;

const isRule = (value: unknown): value is PretendRule => {
  if (typeof value !== "object" || !value) return false;
  const { kind, address, ms } = value as Partial<Record<keyof PretendRule, unknown>>;
  return KINDS.includes(kind as PretendKind) && (address === null || (typeof address === "string" && address.length < 2000)) && (ms === undefined || (typeof ms === "number" && ms >= 0));
};
/** From a text that anybody may have changed. */
export const parseRules = (text: string | null | undefined): PretendRule[] => {
  try {
    const rules = JSON.parse(text ?? "[]") as unknown;
    return Array.isArray(rules) ? rules.filter(isRule).slice(0, MAX_RULES) : [];
  } catch {
    return [];
  }
};

/** Without a regular expression, because many "*" in one can take forever. */
const fits = (pattern: string, text: string): boolean => {
  const parts = pattern.split("*");
  if (parts.length === 1) return pattern === text;
  const [first, last] = [parts[0], parts.at(-1)!];
  if (text.length < first.length + last.length || !text.startsWith(first) || !text.endsWith(last)) return false;
  let from = first.length;
  for (const part of parts.slice(1, -1)) {
    const at = text.indexOf(part, from);
    if (at < 0) return false;
    from = at + part.length;
  }
  return from <= text.length - last.length;
};
const withoutEnd = (path: string): string => path.replace(/(.)\/+$/, "$1");

/** `url`: a path of this site, or a whole address. The query does not count. */
export const covers = ({ address }: PretendRule, url: string): boolean => {
  if (address === null) return true;
  const [plain] = url.split(/[?#]/);
  const wanted = withoutEnd(address.split(/[?#]/)[0]);
  const path = plain.replace(/^\w+:\/\/[^/]*/, "") || "/";
  return fits(wanted, withoutEnd(/^\w+:\/\//.test(wanted) ? plain : path));
};

export const pretendedFor = (rules: readonly PretendRule[], url: string): Pretended | null => {
  const own = rules.filter((rule) => covers(rule, url));
  if (!own.length) return null;
  const ms = Math.min(MAX_MS, Math.max(0, ...own.map((rule) => (rule.kind === "slow" ? (rule.ms ?? 0) : 0))));
  const result = KINDS.find((kind) => kind !== "slow" && own.some((rule) => rule.kind === kind)) as Pretended["result"] | undefined;
  return { ms, result: result ?? null };
};

const RESULTS = { offline: "offline", failed: "status 500", empty: "empty lists" } as const;
const seconds = (ms: number): string => `${ms / 1000} s`;
export const pretendedWords = ({ ms, result }: Pretended): string => [ms > 0 && `slow, ${seconds(ms)}`, result && RESULTS[result]].filter(Boolean).join(", ");
export const ruleWords = ({ kind, address, ms = 0 }: PretendRule): string =>
  `${address ?? "All requests"}: ${kind === "slow" ? `slow, ${seconds(ms)}` : RESULTS[kind]}`;

/** The same value with nothing in its lists. Everything else stays, also a number that says how many there were. */
export const emptied = (value: unknown): unknown => {
  if (Array.isArray(value)) return [];
  if (typeof value !== "object" || value === null || ![Object.prototype, null].includes(Object.getPrototypeOf(value) as null)) return value;
  return Object.fromEntries(Object.entries(value).map(([name, part]) => [name, emptied(part)]));
};

/** Ends early, with the reason of the signal, when nobody waits anymore. */
export const pause = (ms: number, signal?: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const stop = (): void => {
      clearTimeout(timer);
      reject(signal!.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", stop);
      resolve();
    }, ms);
    signal?.addEventListener("abort", stop, { once: true });
  });
