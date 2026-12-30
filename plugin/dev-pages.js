import { readdir, readFile, stat } from "node:fs/promises";
import { join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { networkOf } from "./dev-network.js";
import { isPageFile } from "./page-exports.js";
import { serverFileOf } from "./server-file.js";
import { clientAddressOf, pathOf, sendResponse, toRequest } from "./server/node-http.mjs";

/** Names composables and where they were, for errors on the server. */
const ERROR_REPORTS = fileURLToPath(new URL("../src/runtime/error-report.ts", import.meta.url));

/** In dev, load() runs on the server through this address, just like it does at build time. */
const ENDPOINT = "/__compose-typescript/data";

/** Loading the app on the server costs time, so apps without such pages are told apart by their text. */
const mayRenderOnServer = async (root, entry) => {
  const names = await readdir(join(root, "src"), { recursive: true }).catch(() => []);
  const files = names.map((name) => join(root, "src", name).replaceAll("\\", "/")).filter(isPageFile);
  const texts = await Promise.all([join(root, entry), ...files].map((file) => readFile(file, "utf8").catch(() => "")));
  return texts.some((text) => /\brendering\b[^\n]*["']server["']/.test(text));
};

/** Tells the page that the developer panel had its hand in it. A tab that asked for nothing of the kind then loads it again. */
const PRETENDED_MARK = '<meta name="compose-typescript-pretended">';
/** For a page of which nothing came about: the error overlay, which Vite adds to it, has to show why. */
const EMPTY_PAGE = '<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width"><title>Error</title></head><body>' +
  '<script id="compose-typescript-data" type="application/json">{"status":500}</script></body></html>';

export const serveDevPages = (server, entry, serverEntry, addFailure) => {
  const { root, base } = server.config;
  networkOf(server)?.setServerEntry(serverEntry);

  /** src/server.ts, or null. */
  const loadServer = async () => {
    if (!serverFileOf(root, serverEntry)) return null;
    const { default: own } = await server.ssrLoadModule(serverEntry);
    if (!own?.handle) throw new Error(`${serverEntry} needs "export default createServer({ ... })".`);
    return own;
  };
  const isApiAddress = (pathname) => (pathname.startsWith(base) ? pathname.slice(base.length - 1) : pathname).match(/^\/+api(\/|$)/) !== null;

  /** `page` is the address people see, also when only its data is asked for. */
  const answer = async (req, res, url, page, during, { isPretended = false } = {}) => {
    const { default: app } = await server.ssrLoadModule(entry);
    const { onErrorReport } = await server.ssrLoadModule(ERROR_REPORTS);
    const reports = new Map();
    const stop = onErrorReport((report) => void reports.set(report.error, report));
    const failing = [];
    const onError = (error) => {
      if (!networkOf(server)?.failed(error)) failing.push(addFailure(error, page, during, reports.get(error)));
    };
    try {
      const html = await server.transformIndexHtml(url, await readFile(join(root, "index.html"), "utf8"));
      const template = isPretended ? html.replace(/<head[^>]*>/i, (head) => head + PRETENDED_MARK) : html;
      const { request, abort } = toRequest(req, { url });
      const [files, own] = [{ template, pages: {}, texts: {}, lazy: {} }, await loadServer()];
      const from = { clientAddress: clientAddressOf(req), readFile: readFromHere };
      let response = await (own ? own.handle(app, request, files, onError, from) : app.handle(request, files, onError, from));
      // The page asks for the reason as soon as it has the answer.
      await Promise.all(failing);
      if (during === "page" && response.status === 500 && response.headers.get("content-type")?.startsWith("text/plain")) {
        response = new Response(await server.transformIndexHtml(url, EMPTY_PAGE), { status: 500, headers: { "Content-Type": "text/html; charset=utf-8" } });
      }
      await sendResponse(response, res, abort);
    } finally {
      stop();
    }
  };

  /** Whatever the dev server would give a browser, for the pictures in share images. */
  const readFromHere = async (address) => {
    const [own] = server.resolvedUrls?.local ?? [];
    if (!own || !/^\/(?!\/)/.test(address)) throw new Error("it is not a file of this site");
    const answer = await fetch(new URL(address, own));
    if (!answer.ok) throw new Error(`HTTP ${answer.status}`);
    return new Uint8Array(await answer.arrayBuffer());
  };

  /** With notes for the developer panel, when that is on. */
  const answerWatched = async (req, res, url, page, during) => {
    const kind = during === "page" && req.method === "POST" ? "action" : during;
    const network = networkOf(server);
    if (!network) return answer(req, res, url, page, during);
    await network.watch(req, res, { kind, path: page }, (how) => answer(req, res, url, page, during, how));
  };

  /** Hosts look for a file first, so a picture that is opened on its own is not a page of "/[...rest]" here either. */
  const isPublicFile = async (pathname) => {
    const { publicDir } = server.config;
    if (!publicDir || !pathname.startsWith(base)) return false;
    try {
      const file = resolve(publicDir, `./${decodeURIComponent(pathname.slice(base.length))}`);
      return file.startsWith(resolve(publicDir) + sep) && (await stat(file)).isFile();
    } catch {
      return false;
    }
  };
  const isServerPage = async (pathname) => {
    if (!(await mayRenderOnServer(root, entry)) || (await isPublicFile(pathname))) return false;
    const { default: app } = await server.ssrLoadModule(entry);
    const route = (await app.listRoutes()).find((r) => r.pattern !== "/404" && new RegExp(r.addresses).test(pathname));
    return route?.rendering === "server";
  };

  server.middlewares.use(async (req, res, next) => {
    try {
      // Not new URL(req.url, ...): "//" alone is no address, and one image on any website would stop the dev server.
      const url = new URL(`http://localhost${pathOf(req.url ?? "/")}`);
      if (url.pathname.endsWith(ENDPOINT)) {
        const page = new URL(`http://localhost${pathOf(url.searchParams.get("path") ?? "/")}`);
        await answerWatched(req, res, `${base}${page.pathname.slice(1).replace(/\/$/, "")}/data.json${page.search}`.replace(/^\/\/+/, "/"), page.pathname + page.search, "load");
      } else if (isApiAddress(url.pathname) && (await loadServer())?.hasApi) {
        await answerWatched(req, res, req.url, url.pathname + url.search, "api");
      } else if (req.method === "GET" && url.pathname.endsWith("/share-image.png") && !(await isPublicFile(url.pathname))) {
        await answer(req, res, req.url, url.pathname + url.search, "card");
      } else if ((req.method === "POST" || (req.method === "GET" && req.headers.accept?.includes("text/html"))) && (await isServerPage(url.pathname))) {
        await answerWatched(req, res, req.url, url.pathname + url.search, "page");
      } else next();
    } catch (error) {
      next(error);
    }
  });
};
