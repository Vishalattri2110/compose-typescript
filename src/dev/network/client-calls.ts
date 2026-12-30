/** Notes what the HTTP clients of the page do: who asked, what the cache and the interceptors had to do with it, and every try. */
import { HttpError } from "../../network/http-error.ts";
import type { HttpRequest, SendRequest } from "../../network/http-request.ts";
import type { CallObserver, NetworkObserver } from "../../network/network-observer.ts";
import { coverHeaders, coverUrl } from "./cover.ts";
import { pretendedHere } from "./pretend.ts";
import { emptied, pause, PRETENDED, pretendedWords, type Pretended } from "./pretend-rules.ts";
import { viewModelOf } from "./who-asked.ts";

/** One time that something went out, or would have. */
export interface SentRequest {
  /** 1 for the first try. An interceptor can send more than once in the same try. */
  attempt: number;
  ms: number | null;
  status: number | null;
  error: string | null;
  /** What interceptors made of it, one sentence each. */
  changes: string[];
  /** As it went out. Secrets are in here, so it is never shown as it is. */
  request: { method: string; url: string; headers: Record<string, string>; body: string | null };
  /** By performance.now(). */
  from: number;
}
export interface ClientCall {
  id: number;
  /** By Date.now(). */
  at: number;
  method: string;
  /** Not covered, for comparing. */
  url: string;
  stack(): string;
  viewModel: string | null;
  signal: AbortSignal | undefined;
  from: number;
  ms: number | null;
  outcome: "running" | "done" | "failed" | "cancelled";
  error: string | null;
  /** "shared": it joined the same request that was on its way. "old": from the cache, while a new answer is fetched. */
  source: "network" | "cache" | "old" | "shared";
  attempts: number;
  sent: SentRequest[];
  /** An interceptor gave back another answer than the one that came. */
  isAnswerChanged: boolean;
  pretended: string | null;
}
export interface ClientCalls extends NetworkObserver {
  /** The newest last. */
  readonly all: readonly ClientCall[];
  onChange: (() => void) | null;
  /** Hears about every request right before it goes out. */
  onSent: ((call: ClientCall, sent: SentRequest) => void) | null;
  onDone: ((call: ClientCall, value: unknown) => void) | null;
  clear(): void;
}

const LIMIT = 200;
/** Enough to get past this client and its helpers. */
const FRAMES = 30;
const stackHere = (): (() => string) => {
  const limits = Error as { stackTraceLimit?: number };
  const before = limits.stackTraceLimit;
  limits.stackTraceLimit = FRAMES;
  const error = new Error();
  limits.stackTraceLimit = before;
  return () => error.stack ?? "";
};

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));
const bodyText = (body: BodyInit | undefined): string | null => (typeof body === "string" ? body : body instanceof URLSearchParams ? String(body) : null);

/** In words, with the values of headers that may be seen. */
export const changesBetween = (before: HttpRequest, after: HttpRequest): string[] => {
  const byName = ({ headers }: HttpRequest) => new Map(Object.entries(headers).map(([name, value]) => [name.toLowerCase(), { name, value }]));
  const [had, has] = [byName(before), byName(after)];
  const shown = (name: string, value: string): string => `${name}: ${coverHeaders([[name, value]])[name]}`;
  const changes: string[] = [];
  if (before.method !== after.method) changes.push(`Made ${after.method} out of ${before.method}`);
  if (before.url !== after.url) changes.push(`Changed the address to ${coverUrl(after.url)}`);
  for (const [key, { name, value }] of has) {
    if (!had.has(key)) changes.push(`Added the header ${shown(name, value)}`);
    else if (had.get(key)!.value !== value) changes.push(`Changed the header to ${shown(name, value)}`);
  }
  for (const [key, { name }] of had) if (!has.has(key)) changes.push(`Took away the header ${name}`);
  if (before.body !== after.body) changes.push("Changed the body");
  return changes;
};

const pretendedAnswer = async ({ result, ms }: Pretended, request: HttpRequest, send: SendRequest): Promise<Response> => {
  if (ms) await pause(ms, request.signal);
  // The same error as the client makes of a failed fetch().
  if (result === "offline") throw new HttpError("network", "The server could not be reached.", { cause: new TypeError(`${PRETENDED}: there is no connection.`) });
  if (result === "failed") return new Response(JSON.stringify({ error: PRETENDED }), { status: 500, headers: { "Content-Type": "application/json" } });
  const response = await send(request);
  if (result !== "empty" || !response.ok || !/\bjson\b/i.test(response.headers.get("Content-Type") ?? "")) return response;
  const text = await response.text();
  const { status, statusText, headers } = response;
  const others = new Headers(headers);
  for (const name of ["Content-Length", "Content-Encoding"]) others.delete(name);
  try {
    return new Response(text && JSON.stringify(emptied(JSON.parse(text))), { status, statusText, headers: others });
  } catch {
    return new Response(text, { status, statusText, headers: others }); // not JSON, and the client says so
  }
};

/** An address without a site means this one, whatever the client was told. */
const pretendedCall = (method: string, url: string): Pretended | null => {
  const isHere = URL.canParse(url, location.href) && new URL(url, location.href).origin === location.origin;
  const pretended = pretendedHere(isHere ? url.replace(location.origin, "") || "/" : url);
  if (pretended?.result !== "empty" || method === "GET") return pretended;
  // What comes back after a change is no list that people look at.
  return pretended.ms ? { ms: pretended.ms, result: null } : null;
};

export const createClientCalls = (onRealtime: NetworkObserver["realtime"] = () => {}): ClientCalls => {
  let all: ClientCall[] = [];
  let next = 1;
  const changed = (): void => calls.onChange?.();

  const observe = (call: ClientCall, pretended: Pretended | null): CallObserver => {
    let last: Response | null = null;
    const finish = (outcome: ClientCall["outcome"], error: string | null): void => {
      call.ms = performance.now() - call.from;
      call.outcome = outcome;
      call.error = error;
      call.viewModel ??= viewModelOf(call.signal);
      if (!call.attempts && call.source === "network") call.source = "shared";
      changed();
    };
    return {
      isPretended: pretended !== null,
      cached(isFresh) { call.source = isFresh ? "cache" : "old"; },
      tried(before, send) {
        const attempt = ++call.attempts;
        return async (request) => {
          const sent: SentRequest = {
            attempt, ms: null, status: null, error: null, changes: changesBetween(before, request), from: performance.now(),
            request: { method: request.method, url: request.url, headers: { ...request.headers }, body: bodyText(request.body) },
          };
          call.sent.push(sent);
          calls.onSent?.(call, sent);
          try {
            const response = await (pretended ? pretendedAnswer(pretended, request, send) : send(request));
            sent.status = response.status;
            return (last = response);
          } catch (error) {
            sent.error = messageOf(error);
            throw error;
          } finally {
            sent.ms = performance.now() - sent.from;
            changed();
          }
        };
      },
      answered(response) {
        if (response !== last) call.isAnswerChanged = true;
      },
      succeeded(value) {
        finish("done", null);
        calls.onDone?.(call, value);
      },
      failed(error) { finish(call.signal?.aborted ? "cancelled" : "failed", messageOf(error)); },
    };
  };

  const calls: ClientCalls = {
    get all() { return all; },
    onChange: null, onSent: null, onDone: null,
    called({ method, url, signal }) {
      const pretended = pretendedCall(method, url);
      const call: ClientCall = {
        id: next++, at: Date.now(), method, url, stack: stackHere(), viewModel: viewModelOf(signal), signal, from: performance.now(), ms: null, outcome: "running", error: null,
        source: "network", attempts: 0, sent: [], isAnswerChanged: false, pretended: pretended && pretendedWords(pretended),
      };
      all = [...all.slice(1 - LIMIT), call];
      changed();
      return observe(call, pretended);
    },
    realtime: onRealtime,
    clear() {
      all = [];
      changed();
    },
  };
  return calls;
};
