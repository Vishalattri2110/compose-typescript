import { downloadPage } from "../router/page-code.ts";
import type { PagePayload } from "../router/page.ts";
import { renderingOf, type MatchedRoute } from "../router/routes.ts";
import { RequestValues, ScriptNonce } from "../router/request-values.ts";
import { stripBase, withBase } from "../router/urls.ts";
import type { ErrorMoment } from "../runtime/error-report.ts";
import { tell, type ErrorHandler } from "../runtime/failures.ts";
import { STYLE_ID } from "../style/css-registry.ts";
import { setCaching } from "./caching.ts";
import { RequestCookies } from "./cookies.ts";
import type { AroundRequest } from "./create-app.ts";
import { Refusal } from "./incoming.ts";
import { answerOf, readForm, wantsAnswer } from "./page-actions.ts";
import { DATA_FILE, pageAddress } from "./payload.ts";
import type { RequestContext, ServerParts } from "./server-app.ts";
import { fillTemplate, noncedHead, noncedTemplate, type BuiltFiles } from "./template.ts";

const LOAD_TIMEOUT_MS = 30_000;
const HTML = "text/html; charset=utf-8";

const STREAM_MARK = "<!--compose-typescript-page-->";
/** Swaps the shell for the page. Runs before the start file of the app, which then takes over finished HTML. */
const SHOW_PAGE = `(function(d){var t=d.getElementById("compose-typescript-page"),a=d.getElementById("app"),o=d.getElementById("${STYLE_ID}"),` +
  `n=d.getElementById("compose-typescript-next-css");n.remove();o.textContent=n.textContent;a.replaceChildren(t.content);t.remove()})(document)`;

type Answer = { status: number; headers: Headers };
/** `isHandled`: the error screen of the app is the answer. */
type Report = (error: unknown, during: ErrorMoment, isHandled: boolean) => void;

export const createRequestHandler = ({ resolve, loadLayout, loadData, leaving, runAction, render }: ServerParts) => {
  /** load() of the page next to that of the layout. A failure becomes a payload with status 500. */
  const loadAll = async (
    match: MatchedRoute, shared: Promise<Pick<PagePayload, "layout">>, signal: AbortSignal, context: RequestContext | undefined, onError: Report,
  ): Promise<PagePayload> => {
    const page = loadData(match, signal, context).catch((error): PagePayload => {
      onError(error, "load", true);
      return { status: 500 };
    });
    // Without its data the layout cannot be shown, so that failure is not caught here.
    return { ...(await shared), ...(await page) };
  };

  const notAllowed = () => new Response("Method not allowed", { status: 405, headers: { Allow: "GET, HEAD" } });

  const document = async (match: MatchedRoute, payload: PagePayload, files: BuiltFiles, onError: Report) => {
    try {
      return { page: await render(match, payload, files), payload };
    } catch (error) {
      if (payload.status === 500) throw error;
      onError(error, "compose", true);
      const failed: PagePayload = { status: 500, layout: payload.layout };
      return { page: await render(match, failed, files), payload: failed };
    }
  };

  /** Sends the layout at once, and the page in the same answer when load() is done. */
  const stream = async (match: MatchedRoute, files: BuiltFiles, context: RequestContext, controller: AbortController, onError: Report) => {
    const nonce = context.get(ScriptNonce);
    const mark = nonce && ` nonce="${nonce}"`;
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(LOAD_TIMEOUT_MS)]);
    const shared = loadLayout(match.locale, signal);
    const loading = loadAll(match, shared, signal, context, onError);
    loading.catch(() => {}); // the same failure surfaces on the next line
    const { layout } = await shared;
    const shell = await render(match, { status: 200, layout }, files, { isWaiting: true });
    const [start, end] = fillTemplate(noncedTemplate(files.template, nonce), { ...shell, head: noncedHead(shell.head, nonce), html: `${shell.html}</div>${STREAM_MARK}` }).split(`${STREAM_MARK}</div>`);
    const encoder = new TextEncoder();

    return new ReadableStream<Uint8Array>({
      async start(output) {
        const send = (html: string) => {
          if (!controller.signal.aborted) output.enqueue(encoder.encode(html));
        };
        let isLoaded = false;
        try {
          send(start);
          const loaded = await loading;
          isLoaded = true;
          if (loaded.redirect) {
            const target = JSON.stringify(loaded.redirect).replace(/</g, "\\u003c");
            send(`<script${mark}>location.replace(${target})</script>${end}`);
          } else {
            const { page } = await document(match, loaded, files, onError);
            send(`<template id="compose-typescript-page">${page.html}</template><style${mark} id="compose-typescript-next-css" media="not all">${page.css}</style>` +
              `<script${mark}>${SHOW_PAGE}</script>${page.data}${end}`);
          }
        } catch (error) {
          if (!controller.signal.aborted) {
            onError(error, isLoaded ? "compose" : "load", false);
            send(end);
          }
        }
        if (!controller.signal.aborted) output.close();
      },
      cancel: () => controller.abort(),
    });
  };

  /**
   * One request in, one answer out, without anything kept in between. Composing never waits, so what it keeps in
   * module variables, such as the style rules, cannot mix with another request.
   */
  return async (request: Request, files: BuiltFiles, report?: ErrorHandler, around?: AroundRequest): Promise<Response> => {
    const isPost = request.method === "POST";
    if (!isPost && request.method !== "GET" && request.method !== "HEAD") return notAllowed();
    const url = new URL(request.url);
    const path = stripBase(url.pathname);
    const isData = path.endsWith(DATA_FILE);
    const answer: Answer = { status: 200, headers: new Headers() };
    const onError: Report = (error, during, isHandled) => {
      if (request.signal.aborted) return; // the visitor left
      tell(null, error, during, isHandled, report);
      if (!report) console.error(`${request.method} ${url.pathname} failed:`, error);
    };
    let during: ErrorMoment = "load";
    const respond = (body: string | ReadableStream<Uint8Array>, type: string): Response => {
      answer.headers.set("Content-Type", type);
      return new Response(request.method === "HEAD" ? null : body, answer);
    };

    try {
      const match = resolve(pageAddress(path));
      const module = match.route && (await downloadPage(match.route));
      const isPerRequest = match.route !== null && renderingOf(match.route) === "server";
      // load() sees the address of the page, also when only its data is asked for.
      const pageUrl = new URL((isData ? withBase(path.slice(0, -DATA_FILE.length)) || "/" : url.pathname) + url.search, url);
      const cookies = around?.cookies ?? new RequestCookies(request);
      const context: RequestContext = {
        request: isData ? new Request(pageUrl, { headers: request.headers, signal: request.signal }) : request, cookies, response: answer, get: around?.get ?? new RequestValues().get, clientAddress: around?.clientAddress ?? null,
      };
      const cacheControl = isPerRequest && !isPost ? module?.cacheControl : undefined;
      const signal = AbortSignal.any([request.signal, AbortSignal.timeout(LOAD_TIMEOUT_MS)]);

      /** Known without load() of the page. */
      let posted: PagePayload | null = null;
      if (around?.thrown) {
        try {
          posted = leaving(around.thrown.error, match);
        } catch (error) {
          onError(error, "request", true);
          posted = { status: 500 };
        }
        if (isPost && wantsAnswer(request)) {
          answer.status = posted.status;
          setCaching(answer, undefined, cookies);
          return respond(JSON.stringify(answerOf(posted)), "application/json");
        }
      } else if (isPost) {
        const actions = isPerRequest && !isData ? module?.actions : undefined;
        if (typeof actions !== "object") return notAllowed();
        const { name, data } = await readForm(request, url, actions, (action) => action.maxBytes(match));
        posted = await runAction(match, name, data, signal, context).catch((error): PagePayload => {
          onError(error, "action", true);
          return { status: 500 };
        });
        if (posted.form && answer.status === 200) answer.status = 422;
        if (wantsAnswer(request)) {
          if (posted.status !== 200) answer.status = posted.status;
          setCaching(answer, undefined, cookies);
          return respond(JSON.stringify(answerOf(posted)), "application/json");
        }
        // The same page, asked for anew: loading it again must not send the form again.
        if (posted.status === 200 && !posted.form) posted.redirect ??= url.pathname + url.search;
      }

      if (!posted && isPerRequest && module?.streaming && !isData && request.method === "GET") {
        const controller = new AbortController();
        request.signal.addEventListener("abort", () => controller.abort(), { once: true });
        const body = await stream(match, files, context, controller, onError);
        setCaching(answer, cacheControl, cookies);
        return respond(body, HTML);
      }

      const isLeft = posted !== null && (posted.redirect !== undefined || posted.status !== 200);
      const loaded: PagePayload = isLeft ? { ...(await loadLayout(match.locale, signal)), ...posted! } : await loadAll(match, loadLayout(match.locale, signal), signal, isPerRequest ? context : undefined, onError);
      if (isData) {
        answer.status = loaded.status;
        setCaching(answer, loaded.status === 200 ? cacheControl : undefined, cookies);
        return respond(JSON.stringify(loaded), "application/json");
      }
      if (loaded.redirect) {
        const { redirectStatus = 302 } = loaded;
        // The next page is asked for, and the form is not sent again.
        answer.status = isPost && redirectStatus < 307 ? 303 : redirectStatus;
        answer.headers.set("Location", loaded.redirect);
        setCaching(answer, undefined, cookies);
        return new Response(null, answer);
      }
      during = "compose";
      const { page, payload } = await document(match, { ...loaded, ...(posted?.form && { form: posted.form }) }, files, onError);
      // What load() chose, e.g. 410 or 403, unless the page did not come about.
      if (payload.status !== 200) answer.status = payload.status;
      setCaching(answer, payload.status === 200 ? cacheControl : undefined, cookies);
      const nonce = context.get(ScriptNonce);
      return respond(fillTemplate(noncedTemplate(files.template, nonce), { ...page, head: noncedHead(page.head, nonce) }), HTML);
    } catch (error) {
      if (error instanceof Refusal) return new Response(error.message, { status: error.status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
      onError(error, during, false);
      // Not even the error screen could be made, so this has to do without the app.
      return new Response(isData || (isPost && wantsAnswer(request)) ? '{"status":500}' : "Internal server error", {
        status: 500, headers: { "Content-Type": isData || (isPost && wantsAnswer(request)) ? "application/json" : "text/plain; charset=utf-8", "Cache-Control": "no-store" },
      });
    }
  };
};
