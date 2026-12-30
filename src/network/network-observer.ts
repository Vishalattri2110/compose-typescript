/**
 * Lets the developer tools see what the clients of this folder do, and change it on purpose. Dev only: whoever calls something here asks
 * `import.meta.env.DEV` first, so a build has nothing of it.
 */
import type { HttpClient } from "./http-client.ts";
import type { HttpRequest, SendRequest } from "./http-request.ts";

/** One call of a client, from the start to the end. */
export interface CallObserver {
  /** The answer comes from memory. `isFresh`: false when a new one is fetched behind it. */
  cached(isFresh: boolean): void;
  /** One try. `request` is what the interceptors get, and `send` the last step behind them. The one that comes back takes its place. */
  tried(request: HttpRequest, send: SendRequest): SendRequest;
  /** What came out of the interceptors. */
  answered(response: Response): void;
  succeeded(value: unknown): void;
  failed(error: unknown): void;
  /** The cache must neither hide what is pretended nor keep it. */
  readonly isPretended: boolean;
}
export interface RealtimeNote {
  kind: "opened" | "closed" | "in" | "out" | "dropped";
  /** Whole, or as it was given to the client. */
  url: string;
  /** The message as it was sent. */
  text?: string;
}
export interface NetworkObserver {
  /** Called in the same turn as the method of the client, so the stack leads to whoever asked. */
  called(call: { method: string; url: string; signal?: AbortSignal }): CallObserver;
  realtime(note: RealtimeNote): void;
}

let observer: NetworkObserver | null = null;
export const observeNetwork = (next: NetworkObserver | null): void => {
  observer = next;
};
export const tellRealtime = (kind: RealtimeNote["kind"], url: string, text?: string): void => observer?.realtime({ kind, url, text });

/** The options go through all of the client, so the call travels in them. */
const CALL = Symbol("call");
type Watched = { [CALL]?: CallObserver };
export const callOf = (options: object): CallObserver | undefined => (options as Watched)[CALL];

export const watchTry = (options: object, request: HttpRequest, send: SendRequest): SendRequest => callOf(options)?.tried(request, send) ?? send;

/** The same client. Only what an observer has to know is told on the way. */
export const watchClient = (client: HttpClient, urlOf: (path: string, options?: { query?: any }) => string): HttpClient => {
  const watched = <O extends { query?: any; signal?: AbortSignal }, T>(method: string, path: string, options: O | undefined, run: (options?: O) => Promise<T>): Promise<T> => {
    if (!observer) return run(options);
    const call = observer.called({ method, url: urlOf(path, options), signal: options?.signal });
    const own = { ...options, ...(call.isPretended && { cache: undefined, merge: undefined }), [CALL]: call } as unknown as O;
    // Not finally(): an error that nobody catches has to stay one.
    return run(own).then((value) => {
      call.succeeded(value);
      return value;
    }, (error: unknown) => {
      call.failed(error);
      throw error;
    });
  };
  return {
    cache: client.cache,
    get: (path, options) => watched("GET", path, options, (own) => client.get(path, own)),
    post: (path, body, options) => watched("POST", path, options, (own) => client.post(path, body, own)),
    put: (path, body, options) => watched("PUT", path, options, (own) => client.put(path, body, own)),
    patch: (path, body, options) => watched("PATCH", path, options, (own) => client.patch(path, body, own)),
    delete: (path, options) => watched("DELETE", path, options, (own) => client.delete(path, own)),
    download: (path, options) => watched("GET", path, options, (own) => client.download(path, own)),
  };
};
