/** What the dev server did for this app. See plugin/dev-network.js, which has covered every secret before it sends this. */
import type { Place } from "../panel/source-places.ts";

export interface ServerFetch {
  method: string;
  url: string;
  /** Milliseconds after the request began. */
  at: number;
  ms: number | null;
  status: number | null;
  error: string | null;
  headers: Record<string, string>;
  body?: unknown;
  /** Only JSON, and only when it is not too long. */
  answer?: unknown;
  size: number | null;
  /** The lines of the app that led to it, the innermost first. */
  places: Place[];
}
export interface ServerProblem {
  message: string;
  place: Place | null;
}
export interface ServerPart {
  /** "load()", "loadLayout()", or "action send" */
  name: string;
  file: string | null;
  ms: number | null;
  error: ServerProblem | null;
  /** notFound() or redirect() was called. */
  leaves: string | null;
}
export interface ServerRequest {
  id: number;
  version: number;
  /** By Date.now() of the server. */
  at: number;
  kind: "load" | "page" | "action" | "api";
  method: string;
  path: string;
  /** The page that people were on. */
  page: string | null;
  file: string | null;
  ms: number | null;
  status: number | null;
  pretended: string | null;
  error: ServerProblem | null;
  parts: ServerPart[];
  fetches: ServerFetch[];
  /** `first` and `second` are places in `fetches`. */
  hints: { kind: "twice" | "waiting"; first: number; second: number; ms: number }[];
}
export interface ApiRouteInfo {
  /** "/api/notes/[id]" */
  pattern: string;
  file: string;
  methods: string[];
}
interface Answer {
  start: string;
  version: number;
  requests: ServerRequest[];
  api?: ApiRouteInfo[];
}

const ASK = `${import.meta.env.BASE_URL}__compose-typescript/network`;
const LIMIT = 100;

export interface ServerRequests {
  /** The newest last. */
  readonly all: readonly ServerRequest[];
  onChange: (() => void) | null;
  /** Hears about every request that is over, once. */
  onDone: ((request: ServerRequest) => void) | null;
  /** Gets what is new. Several questions at once become one. */
  ask(): Promise<void>;
  apiRoutes(): Promise<ApiRouteInfo[] | null>;
  clear(): void;
}

export const createServerRequests = (): ServerRequests => {
  let known = new Map<number, ServerRequest>();
  let start = "";
  let since = 0;
  /** Those up to here were cleared. */
  let cleared = 0;
  const told = new Set<number>();
  let asking: Promise<void> | null = null;
  let isAskedAgain = false;

  const send = async (question: { api?: true }): Promise<Answer | null> => {
    try {
      const response = await fetch(ASK, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ start, since, ...question }) });
      return response.ok ? ((await response.json()) as Answer) : null;
    } catch {
      return null; // the server is gone; what is known stays
    }
  };
  const take = (answer: Answer): void => {
    if (answer.start !== start) {
      // Another start of the server counts from the beginning.
      [known, start, cleared] = [new Map(), answer.start, 0];
      told.clear();
    }
    since = answer.version;
    for (const request of answer.requests) {
      if (request.id > cleared) known.set(request.id, request);
      if (request.ms === null || told.has(request.id)) continue;
      told.add(request.id);
      requests.onDone?.(request);
    }
    for (const id of known.keys()) if (known.size > LIMIT) known.delete(id);
    if (answer.requests.length) requests.onChange?.();
  };
  const requests: ServerRequests = {
    get all() { return [...known.values()]; },
    onChange: null, onDone: null,
    ask() {
      if (asking) isAskedAgain = true;
      return (asking ??= send({}).then((answer) => {
        asking = null;
        if (answer) take(answer);
        if (!isAskedAgain) return;
        isAskedAgain = false;
        return requests.ask();
      }));
    },
    async apiRoutes() {
      const answer = await send({ api: true });
      if (answer) take(answer);
      return answer?.api ?? null;
    },
    clear() {
      cleared = Math.max(cleared, ...known.keys());
      known = new Map();
      requests.onChange?.();
    },
  };
  return requests;
};
