import { setCaching } from "../app/caching.ts";
import type { RequestCookies } from "../app/cookies.ts";
import { readBody, readFormData, Refusal } from "../app/incoming.ts";
import { messagesOf, type StandardSchema } from "../forms/standard-schema.ts";
import { NotFoundError, RedirectError, type Params, type ServerLoadContext } from "../router/page.ts";
import { withBase } from "../router/urls.ts";

/** Checks what was sent: a schema of any library that follows Standard Schema, or a function that gives back the value or `undefined`. */
export type BodySchema<T> = StandardSchema<any, T> | ((sent: unknown) => T | undefined);

export interface ApiContext extends Omit<ServerLoadContext, "locale"> {
  /**
   * The JSON that was sent. With a schema it is what the schema makes of it, and what does not fit is answered with 422 and
   * `{ "errors": { "path": "message" } }`. Without one, check it yourself: anyone can send anything.
   */
  readBody: { (): Promise<unknown>; <T>(schema: BodySchema<T>): Promise<T> };
  /** The form that was sent, also one with files. `request.formData()` would read it whatever size it has. */
  readForm: () => Promise<FormData>;
}
export type ApiMethod = (context: ApiContext) => unknown;
export type ApiMethods = { readonly [M in "get" | "post" | "put" | "patch" | "delete"]?: ApiMethod };
export interface ApiOptions {
  /**
   * Lets pages of other websites use this route. They come without the cookies of the visitor, so a session does not count then. Programs
   * that are no browser, such as the one behind a webhook, do not need this.
   */
  crossSite?: boolean;
  /** The largest body. Default: 1 MB */
  maxBytes?: number;
}
export interface ApiRoute {
  readonly methods: ApiMethods;
  readonly options: ApiOptions;
}

/**
 * The default export of a file in src/api. `src/api/notes/[id].ts` answers at /api/notes/7.
 *
 *   export default apiRoute({
 *     get: ({ params }) => notes.find(params.id) ?? notFound(),
 *     put: async ({ params, readBody }) => notes.save(params.id, await readBody(noteSchema)),
 *     delete: ({ params }) => notes.remove(params.id),
 *   });
 *
 * A value becomes JSON, nothing becomes 204, and a Response goes out as it is.
 */
// @__NO_SIDE_EFFECTS__
export const apiRoute = (methods: ApiMethods, options: ApiOptions = {}): ApiRoute => ({ methods, options });

const MAX_BYTES = 1_000_000;
const JSON_TYPE = "application/json";

export const jsonAnswer = (value: unknown, status: number, headers: HeadersInit = {}): Response => {
  const own = new Headers(headers);
  own.set("Content-Type", JSON_TYPE);
  return new Response(JSON.stringify(value), { status, headers: own });
};

const reader = (request: Request, maxBytes: number): ApiContext["readBody"] => async <T>(schema?: BodySchema<T>) => {
  if (!/^application\/([\w.-]+\+)?json\b/i.test(request.headers.get("content-type") ?? "")) throw new Refusal(415, "Send JSON.");
  const text = await (await readBody(request, maxBytes)).text();
  let sent: unknown;
  try {
    sent = JSON.parse(text);
  } catch {
    throw new Refusal(400, "This is not JSON.");
  }
  if (!schema) return sent as T;
  if (!("~standard" in schema)) {
    const value = schema(sent);
    if (value === undefined) throw new Refusal(422, "This does not fit.");
    return value;
  }
  const result = await schema["~standard"].validate(sent);
  if (result.issues) throw new Refusal(422, "This does not fit.", messagesOf(result));
  return result.value;
};

export interface ApiRequest extends Pick<ServerLoadContext, "request" | "signal" | "get" | "clientAddress"> {
  cookies: RequestCookies;
  params: Params;
}
/** Calls the function for the method. Errors that nobody expected go to the caller. */
export const answerApi = async ({ methods, options }: ApiRoute, { request, cookies, ...rest }: ApiRequest): Promise<Response> => {
  const response = { status: 200, headers: new Headers() };
  if (options.crossSite) response.headers.set("Access-Control-Allow-Origin", "*");
  const known = (Object.keys(methods) as (keyof ApiMethods)[]).flatMap((name) => (name === "get" ? ["GET", "HEAD"] : [name.toUpperCase()]));
  if (options.crossSite && request.method === "OPTIONS") {
    response.headers.set("Access-Control-Allow-Methods", known.join(", "));
    response.headers.set("Access-Control-Allow-Headers", request.headers.get("access-control-request-headers") ?? "*");
    response.headers.set("Access-Control-Max-Age", "600");
    return new Response(null, { ...response, status: 204 });
  }
  if (!known.includes(request.method)) return jsonAnswer({ error: "Method not allowed" }, 405, [...response.headers, ["Allow", known.join(", ")]]);
  const run = methods[(request.method === "HEAD" ? "get" : request.method.toLowerCase()) as keyof ApiMethods]!;

  const finish = (answer: Response): Response => {
    // Also what was set on `response`, for a Response of one's own.
    const headers = new Headers(answer.headers);
    for (const [name, value] of response.headers) if (name !== "set-cookie" && !headers.has(name)) headers.set(name, value);
    setCaching({ status: answer.status, headers }, undefined, cookies);
    return new Response(request.method === "HEAD" ? null : answer.body, { status: answer.status, statusText: answer.statusText, headers });
  };
  try {
    const maxBytes = options.maxBytes ?? MAX_BYTES;
    const value = await run({ ...rest, request, cookies, response, readBody: reader(request, maxBytes), readForm: async () => (await readFormData(request, maxBytes)).data });
    if (value instanceof Response) return finish(value);
    if (value === undefined) return finish(new Response(null, { status: response.status === 200 ? 204 : response.status }));
    return finish(jsonAnswer(value, response.status));
  } catch (error) {
    if (error instanceof Refusal) return finish(jsonAnswer(error.errors ? { errors: error.errors } : { error: error.message }, error.status));
    if (error instanceof NotFoundError) return finish(jsonAnswer({ error: "Not found" }, 404));
    if (!(error instanceof RedirectError)) throw error;
    const isReading = request.method === "GET" || request.method === "HEAD";
    return finish(new Response(null, { status: isReading || error.status >= 307 ? error.status : 303, headers: { Location: error.href.startsWith("/") ? withBase(error.href) : error.href } }));
  }
};
