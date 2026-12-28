import type { ServerLoadContext } from "../router/page.ts";
import type { RequestValue } from "../router/request-values.ts";
import { checkPattern } from "./addresses.ts";

export interface MiddlewareContext extends Pick<ServerLoadContext, "request" | "cookies" | "signal" | "get"> {
  /** Without the folder of the site and without the language. The same for a page and for its data. */
  path: string;
  /** For what: a page, which includes its data and its forms, or a route in src/api. */
  kind: "page" | "api";
  /** For load(), actions, API routes, and the middleware after this one. */
  set: <T>(value: RequestValue<T>, next: T) => void;
}
export type MiddlewareHandler = (context: MiddlewareContext, next: () => Promise<Response>) => Response | Promise<Response>;
export interface Middleware {
  readonly on: readonly string[] | null;
  readonly run: MiddlewareHandler;
}
export interface MiddlewareOptions {
  /** Where it runs: "/account/**" is /account and everything below, "/shops/*" is one part. Everywhere without it. */
  on?: string | readonly string[];
}

interface MakeMiddleware {
  (run: MiddlewareHandler): Middleware;
  (options: MiddlewareOptions, run: MiddlewareHandler): Middleware;
}
/**
 * Runs before the pages and API routes of the server, and gives back the answer:
 *
 *   export const session = middleware({ on: "/account/**" }, async (context, next) => {
 *     const user = await sessions.find(context.cookies.get("session"));
 *     if (!user) redirect("/sign-in");
 *     context.set(CurrentUser, user);
 *     return next();
 *   });
 *
 * Whoever does not call next() decides alone. Set cookies before next(); headers can be changed on what it gives back. It only sees what
 * reaches the server: exported pages and files come straight from the host, so it cannot protect them. The build fails when it should.
 */
// @__NO_SIDE_EFFECTS__
export const middleware: MakeMiddleware = (first: MiddlewareOptions | MiddlewareHandler, second?: MiddlewareHandler): Middleware => {
  const [{ on }, run] = typeof first === "function" ? [{} as MiddlewareOptions, first] : [first, second!];
  return { on: on === undefined ? null : [on].flat().map((pattern) => checkPattern(pattern as string)), run };
};

/**
 * Something that middleware finds out and others need, such as who is signed in. Like compositionLocalOf(), it has a default.
 *
 *   export const CurrentUser = requestValueOf<User | null>(() => null);
 *
 *   context.set(CurrentUser, user);                                   // in middleware
 *   export const load = ({ get }: ServerLoadContext) => get(CurrentUser); // in a page
 */
// @__NO_SIDE_EFFECTS__
export const requestValueOf = <T>(initial: () => T): RequestValue<T> => ({ initial });
