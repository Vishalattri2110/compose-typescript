import type { ServerLoadContext } from "../router/page.ts";
import type { RequestValue } from "../router/request-values.ts";
import { fromBase64Url, randomBytes, sha256, toBase64Url } from "../passkeys/server/bytes.ts";
import { middleware, type Middleware } from "./middleware.ts";

export interface StoredSession {
  data: unknown;
  /** Milliseconds since 1970. */
  expiresAt: number;
}
/** Where sessions are kept: a table with a key, a text with JSON, and a time. Rows that are over can be deleted at any moment. */
export interface SessionStore {
  read(key: string): StoredSession | null | Promise<StoredSession | null>;
  write(key: string, session: StoredSession): void | Promise<void>;
  delete(key: string): void | Promise<void>;
}
export interface SessionOptions {
  store: SessionStore;
  /** How long somebody stays signed in without coming back. Default: 30 days */
  maxAgeSeconds?: number;
  /** Of the cookie. Default: "session" */
  name?: string;
}
/** Any context that has the request and the cookies: of an action, a route, or load() on the server. */
export type SessionContext = Pick<ServerLoadContext, "request" | "cookies">;

export interface Sessions<T> {
  /** For createServer(). It has to come before the middleware that asks who is signed in. */
  readonly middleware: Middleware;
  /** What start() was given, or null: `get(sessions.current)`. */
  readonly current: RequestValue<T | null>;
  /**
   * Somebody has signed in. Whoever was signed in here before no longer is. Call it in an action or a route, after checking the password:
   *
   *   await sessions.start(context, { userId: user.id });
   *   redirect("/account");
   */
  start(context: SessionContext, data: T): Promise<void>;
  /** The same as `current`, straight from the store. For where the middleware does not run. */
  read(context: SessionContext): Promise<T | null>;
  /** Signs out on this device. */
  end(context: SessionContext): Promise<void>;
}

/** Keeps sessions until the program stops. For trying things out: a new version of the site signs everybody out. */
// @__NO_SIDE_EFFECTS__
export const createMemorySessionStore = (): SessionStore => {
  const all = new Map<string, StoredSession>();
  let sweptAt = 0;
  return {
    read: (key) => all.get(key) ?? null,
    write: (key, session) => {
      const now = Date.now();
      // Not every time: anybody can cause a write by asking for a passkey question.
      if (now - sweptAt > 60_000) {
        sweptAt = now;
        for (const [other, { expiresAt }] of all) if (expiresAt <= now) all.delete(other);
      }
      all.set(key, session);
    },
    delete: (key) => void all.delete(key),
  };
};

const isSecure = (request: Request): boolean => request.url.startsWith("https:");

/**
 * Remembers who is signed in.
 *
 *   export const sessions = createSessions<{ userId: string }>({ store });
 *
 *   createServer({ middleware: [sessions.middleware] });
 *   export const load = ({ get }: ServerLoadContext) => ({ user: get(sessions.current) });
 *
 * The browser gets a random number in a cookie that scripts cannot read. The store only gets a hash of it, so a copy of the store lets nobody
 * in. What start() is given has to survive JSON, and stays on the server.
 */
// @__NO_SIDE_EFFECTS__
export const createSessions = <T>({ store, maxAgeSeconds = 30 * 24 * 60 * 60, name = "session" }: SessionOptions): Sessions<T> => {
  // Browsers take a cookie with this beginning only from this very site, and only over HTTPS. A neighbor on another subdomain cannot set it.
  const cookieOf = (request: Request) => (isSecure(request) ? `__Host-${name}` : name);
  const current: RequestValue<T | null> = {
    initial: () => { throw new Error("Nobody knows who is signed in. Add sessions.middleware to createServer({ middleware: [...] }), before what asks for it."); },
  };
  /**
   * null for what cannot be one of ours. The name is part of it, because others may keep something in the same store, such as the questions
   * of passkeyRoute(). Whoever has such a number must not get in by putting it into this cookie.
   */
  const keyOf = async (token: string | null): Promise<string | null> => {
    const bytes = fromBase64Url(token);
    return bytes?.length === 32 ? `${name}:${toBase64Url(await sha256(bytes))}` : null;
  };
  /** Signed out a moment ago. Another request of the same browser may be about to renew the session, and would bring it back. */
  const ended = new Map<string, number>();
  const remember = (key: string): void => {
    const now = Date.now();
    for (const [other, at] of ended) if (now - at > 60_000) ended.delete(other);
    ended.set(key, now);
  };
  const renew = async (key: string, data: unknown): Promise<boolean> => {
    if (ended.has(key)) return false;
    await store.write(key, { data, expiresAt: Date.now() + maxAgeSeconds * 1000 });
    if (ended.has(key)) await store.delete(key);
    return !ended.has(key);
  };
  const end = async ({ request, cookies }: SessionContext): Promise<void> => {
    const cookie = cookieOf(request);
    const token = cookies.get(cookie);
    if (token === null) return;
    const key = await keyOf(token);
    if (key) {
      remember(key);
      await store.delete(key);
    }
    cookies.delete(cookie);
  };

  const find = async (token: string | null) => {
    const key = await keyOf(token);
    const session = key && (await store.read(key));
    return session && session.expiresAt > Date.now() ? { key, ...session } : null;
  };

  return {
    current, end,
    read: async ({ request, cookies }) => ((await find(cookies.get(cookieOf(request))))?.data as T | undefined) ?? null,
    async start(context, data) {
      // Always another number. Otherwise somebody could give a visitor one that they know, and wait for them to sign in.
      await end(context);
      const token = toBase64Url(randomBytes(32));
      await store.write((await keyOf(token))!, { data, expiresAt: Date.now() + maxAgeSeconds * 1000 });
      context.cookies.set(cookieOf(context.request), token, { maxAgeSeconds });
    },
    middleware: middleware(async ({ request, cookies, set }, next) => {
      const cookie = cookieOf(request);
      const token = cookies.get(cookie);
      const session = await find(token);
      set(current, session ? (session.data as T) : null);
      // Whoever comes back stays signed in. Not written every time, because that is one more change for every page.
      if (session && session.expiresAt - Date.now() < (maxAgeSeconds * 1000) / 2) {
        if (await renew(session.key, session.data)) cookies.set(cookie, token!, { maxAgeSeconds });
      }
      return next();
    }),
  };
};
