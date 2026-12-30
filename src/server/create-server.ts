import type { ComposeApp, RequestOrigin } from "../app/create-app.ts";
import { setCaching } from "../app/caching.ts";
import { RequestCookies } from "../app/cookies.ts";
import { isFromThisSite, redirectToOneSlash } from "../app/incoming.ts";
import { SHARE_IMAGE_FILE } from "../app/share-image-address.ts";
import type { BuiltFiles } from "../app/template.ts";
import { NotFoundError, RedirectError, type Params } from "../router/page.ts";
import { RequestValues } from "../router/request-values.ts";
import { inOrder, matchSegments, normalizePath } from "../router/routes.ts";
import { stripBase } from "../router/urls.ts";
import { tell, type ErrorHandler } from "../runtime/failures.ts";
import { covers, mayCover } from "./addresses.ts";
import { answerApi, jsonAnswer, type ApiRoute } from "./api-route.ts";
import type { Middleware, MiddlewareContext } from "./middleware.ts";

export interface ServerOptions {
  /** `import.meta.glob("./api/**\/*.ts")`: every file has an apiRoute() as its default export. */
  api?: Record<string, unknown>;
  /** Runs in this order, before every page and API route of the server. */
  middleware?: readonly Middleware[];
}
/** What createServer() returns. Make it the default export of `src/server.ts`. */
export interface ComposeServer {
  /** Whether it has routes of its own, and not only middleware. */
  readonly hasApi: boolean;
}
/** For the plugin and the request handler. */
export interface RequestServer extends ComposeServer {
  handle(app: ComposeApp, request: Request, files: BuiltFiles, onError?: ErrorHandler, from?: RequestOrigin): Promise<Response>;
  /** Fails when middleware looks as if it protects a page that never reaches the server. */
  check(app: ComposeApp): Promise<void>;
}

interface Route {
  file: string;
  segments: string[];
  load: () => Promise<ApiRoute>;
}
const TIMEOUT_MS = 30_000;
const UNSAFE = new Set(["POST", "PUT", "PATCH", "DELETE"]);

const routesOf = (api: Record<string, unknown>): Route[] => {
  return inOrder(Object.entries(api).map(([file, module]): Route => {
    const segments = file.replace(/^.*?\/api\//, "").replace(/\.tsx?$/, "").split("/");
    if (segments.at(-1) === "index") segments.pop();
    return {
      file, segments,
      load: async () => {
        const { default: route } = (await (typeof module === "function" ? module() : module)) as { default?: ApiRoute };
        if (!route?.methods) throw new Error(`${file} needs "export default apiRoute({ ... })".`);
        return route;
      },
    };
  }));
};

const withoutCookies = (request: Request): Request => {
  const headers = new Headers(request.headers);
  headers.delete("cookie");
  headers.delete("authorization");
  return new Request(request, { headers });
};
/** One that middleware can change. Those from fetch() cannot be. */
const own = (answer: Response): Response => new Response(answer.body, { status: answer.status, statusText: answer.statusText, headers: answer.headers });

/** createServer() with the inside of what it returns, for the framework and its tests. */
export const buildServer = ({ api = {}, middleware = [] }: ServerOptions): RequestServer => {
  const routes = routesOf(api);
  const hasApi = routes.length > 0;

  const findRoute = (path: string): { route: Route; params: Params } | null => {
    const parts = path.split("/").filter(Boolean).slice(1);
    for (const route of routes) {
      const params = matchSegments(route, parts);
      if (params) return { route, params };
    }
    return null;
  };

  return {
    hasApi,

    async handle(app, given, files, onError, { clientAddress = null, readFile } = {}) {
      const moved = redirectToOneSlash(given);
      if (moved) return moved;
      const url = new URL(given.url);
      const bare = normalizePath(stripBase(url.pathname));
      const isApi = hasApi && (bare === "/api" || bare.startsWith("/api/"));
      const fail = (error: unknown): Response => {
        tell(null, error, "request", false, onError);
        if (!onError) console.error(`${given.method} ${url.pathname} failed:`, error);
        return isApi ? jsonAnswer({ error: "Internal server error" }, 500, { "Cache-Control": "no-store" }) : new Response("Internal server error", { status: 500, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
      };

      try {
        const found = isApi ? findRoute(bare) : null;
        const route = found && (await found.route.load());
        const isForeign = isApi && !isFromThisSite(given, url);
        if (isForeign && !route?.options.crossSite && UNSAFE.has(given.method)) return jsonAnswer({ error: "This came from another website." }, 403);
        // Before anybody asks who that is. A share image is kept and shown to everybody, so nobody's name may get into it.
        const request = url.pathname.endsWith(SHARE_IMAGE_FILE) && !isApi ? new Request(given.url, { method: given.method, signal: given.signal }) : isForeign ? withoutCookies(given) : given;

        const signal = AbortSignal.any([request.signal, AbortSignal.timeout(TIMEOUT_MS)]);
        const cookies = new RequestCookies(request);
        const { get, set } = new RequestValues();
        const context: MiddlewareContext = { request, cookies, signal, get, set, clientAddress, path: isApi ? bare : app.pathOf(url.pathname), kind: isApi ? "api" : "page" };

        const answer = async (): Promise<Response> => {
          if (!isApi) return app.handle(request, files, onError, { cookies, get, clientAddress, readFile });
          if (!route) return jsonAnswer({ error: "Not found" }, 404);
          return answerApi(route, { request, cookies, signal, get, clientAddress, params: found!.params }).catch(fail);
        };
        /** What redirect(), notFound(), and errors in middleware mean. */
        const leave = async (error: unknown): Promise<Response> => {
          if (!isApi) return app.handle(request, files, onError, { cookies, get, clientAddress, thrown: { error } });
          // Whoever asks an API cannot do anything with a page.
          if (error instanceof RedirectError) return jsonAnswer({ redirect: error.href }, 401);
          return error instanceof NotFoundError ? jsonAnswer({ error: "Not found" }, 404) : fail(error);
        };
        const wanted = middleware.filter(({ on }) => !on || on.some((pattern) => covers(pattern, context.path)));
        const run = async (i: number): Promise<Response> => {
          if (i === wanted.length) return answer();
          let isNext = false;
          try {
            const result = await wanted[i].run(context, async () => {
              if (isNext) throw new Error("Middleware called next() twice.");
              isNext = true;
              return own(await run(i + 1));
            });
            if (!(result instanceof Response)) throw new Error('Middleware has to give back the answer: "return next();".');
            return result;
          } catch (error) {
            return leave(error);
          }
        };
        const last = own(await run(0));
        // Nobody else was asked, so nobody else has written them.
        if (!cookies.isWritten) setCaching(last, undefined, cookies);
        return last;
      } catch (error) {
        return fail(error);
      }
    },

    async check(app) {
      const patterns = middleware.flatMap(({ on }) => on ?? []);
      if (!patterns.length) return;
      const complain = (pattern: string, page: string, how: string) => {
        throw new Error(`Middleware is on "${pattern}", which includes ${page}. That page is ${how}, so it never reaches the server and is not protected. Add to it: export const rendering = "server"; or leave it out of "on".`);
      };
      const { urls } = await app.listPages();
      for (const pattern of patterns) {
        for (const { pattern: page, rendering } of await app.listRoutes()) if (rendering === "browser" && page !== "/404" && mayCover(pattern, page)) complain(pattern, page, "made in the browser");
        for (const url of urls) if (covers(pattern, app.pathOf(url))) complain(pattern, url, "exported to a file");
      }
    },
  };
};

/**
 * The part of an app that only runs on the server, as the default export of src/server.ts. Nothing of it gets into the browser.
 *
 *   export default createServer({ api: import.meta.glob("./api/**\/*.ts"), middleware: [session] });
 */
export const createServer: (options: ServerOptions) => ComposeServer = buildServer;
