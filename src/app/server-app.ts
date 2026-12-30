import { EARLY_EVENTS_SCRIPT } from "../host/early-events.ts";
import { escapeHtml } from "../host/server.ts";
import { joinLocale } from "../i18n/locale.ts";
import { downloadPageAndTexts, type ActivePage } from "../router/load-page.ts";
import { downloadPage } from "../router/page-code.ts";
import { NotFoundError, RedirectError, type PageAction, type PagePayload, type Params, type ServerLoadContext, type ShareCard } from "../router/page.ts";
import { RouterHost } from "../router/router-host.ts";
import { AppRouter } from "../router/router.ts";
import { fillPattern, isDynamic, matchRoute, renderingOf, type MatchedRoute } from "../router/routes.ts";
import { stripBase, withBase } from "../router/urls.ts";
import { tell } from "../runtime/failures.ts";
import { COLOR_MODE_SCRIPT } from "../style/color-mode.ts";
import { LAYER_ORDER, STYLE_ID } from "../style/css-registry.ts";
import { addDesignSystems, buildPageCss, createRegistry } from "../style/page-css.ts";
import { barColorsOf } from "./bar-colors.ts";
import type { AppParts, ComposeApp } from "./create-app.ts";
import { buildHead, metaOf, renderHead } from "./head.ts";
import { readBody, redirectToOneSlash } from "./incoming.ts";
import { watchLoad } from "./load-observer.ts";
import { embedPayload, pageAddress } from "./payload.ts";
import { renderWhenReady } from "./render.ts";
import { createRequestHandler } from "./request-handler.ts";
import { SHARE_IMAGE_FILE, liveShareImage } from "./share-image-address.ts";
import { createShareImageAnswer } from "./share-image-answer.ts";
import { renderRss, rssLink } from "./rss.ts";
import { renderRobots, renderSitemap, type SitemapEntry } from "./sitemap.ts";
import { fillTemplate, patternSource, preloadFonts, preloadScript, preloadTags, type BuiltFiles, type RenderedPage } from "./template.ts";

const LOAD_TIMEOUT_MS = 30_000;
const FILE_TIMEOUT_MS = 10_000;
const MOST_FILE_BYTES = 20_000_000;

/** Extra for load() on pages made per request. */
export type RequestContext = Pick<ServerLoadContext, "request" | "cookies" | "response" | "get" | "clientAddress">;

export interface ServerPage extends RenderedPage {
  hasData: boolean;
  /** What meta() says with the data of the page. Not known for a page that is still waiting for it. */
  noindex: boolean;
  css: string;
  /** Data for the browser, part of `head`. A streaming page sends it at the end. */
  data: string;
}
/** What the request handler needs from the app. */
export interface ServerParts {
  resolve(path: string): MatchedRoute;
  loadLayout(locale: string, signal: AbortSignal): Promise<Pick<PagePayload, "layout">>;
  /** What notFound() and redirect() mean. Throws anything else again. */
  leaving(error: unknown, match: MatchedRoute): PagePayload;
  /** load() of the page only. Throws what load() throws, except for notFound() and redirect(). */
  loadData(match: MatchedRoute, signal: AbortSignal, context?: RequestContext): Promise<PagePayload>;
  /** An action of the page. Throws what it throws, except for notFound() and redirect(). */
  runAction(match: MatchedRoute, name: string, data: FormData, signal: AbortSignal, context: RequestContext): Promise<PagePayload>;
  render(match: MatchedRoute, payload: PagePayload, files?: BuiltFiles, state?: Pick<ActivePage, "isWaiting">): Promise<ServerPage>;
}

const START_SCRIPT = `<script>${COLOR_MODE_SCRIPT}</script>`;
/** For a page that people can use before its code is there. */
const START_SCRIPT_WITH_HTML = `<script>${COLOR_MODE_SCRIPT};${EARLY_EVENTS_SCRIPT}</script>`;
const styleTag = (css: string) => `<style id="${STYLE_ID}">${css}</style>`;

/** The part of an app that runs in the build, the dev server, and the request handler. Not in the browser bundle. */
export const createServerApp = (app: AppParts): ComposeApp => {
  const { config, i18n, layout, loadLayout, site, style, error: ErrorView } = app;
  const { routes } = config;
  const feed = site?.url && site.rss ? rssLink(site) : "";
  const resolve = (url: string) => matchRoute(routes, url, i18n);
  const downloadAll = () => Promise.all(routes.map(downloadPage));
  const localized = (path: string) => i18n.locales.map((locale) => ({ locale, url: joinLocale(path, locale, i18n) }));

  /** The same for every page, so it is made once. */
  let made: string | undefined;
  const pageCss = () => (made ??= LAYER_ORDER + buildPageCss(style));
  /**
   * For a page that is made in the browser, so its background is there from the start. A build only runs the files of a theme that is
   * used. The dev server runs all of them, so it cannot tell.
   */
  const shellCss = () => pageCss() + (import.meta.env.COMPOSE_TS_BUILD ? addDesignSystems(createRegistry(style)).toCss() : "");

  const parts: ServerParts = {
    resolve,
    leaving: (error, match) => leaving(error, match),

    async loadLayout(locale, signal) {
      return loadLayout ? { layout: await (import.meta.env.DEV ? watchLoad({ name: "loadLayout()", file: null }, () => loadLayout({ locale, signal })) : loadLayout({ locale, signal })) } : {};
    },

    async loadData(match, signal, context) {
      if (match.status === 404 || !match.route) return { status: 404 };
      await downloadPageAndTexts(match.route, match.locale);
      const { load } = match.route.module!;
      if (typeof load !== "function") return { status: 200 };
      if (renderingOf(match.route) === "browser") {
        throw new Error(`${match.route.file} is rendered in the browser, so its load() never runs. Fetch from a ViewModel, or choose another rendering.`);
      }
      try {
        return { status: 200, data: await (import.meta.env.DEV
          ? watchLoad({ name: "load()", file: match.route.file }, () => load({ params: match.params, locale: match.locale, signal, ...context }))
          : load({ params: match.params, locale: match.locale, signal, ...context })) };
      } catch (e) {
        return leaving(e, match);
      }
    },

    async runAction(match, name, data, signal, context) {
      const action = (match.route!.module!.actions as Record<string, PageAction>)[name];
      try {
        const posted = await (import.meta.env.DEV
          ? watchLoad({ name: `action ${name}`, file: match.route!.file }, () => action.run(data, { params: match.params, locale: match.locale, signal, ...context }))
          : action.run(data, { params: match.params, locale: match.locale, signal, ...context }));
        return { status: 200, ...(posted && { form: { action: name, ...posted } }) };
      } catch (e) {
        return leaving(e, match);
      }
    },

    async render(match, given, files, state = {}) {
      const card = given.status === 200 && !given.shareImage && match.status === 200 ? await cardOf(match) : null;
      // An exported page has its card already, as a file.
      const isLive = card && site?.url && (import.meta.env.DEV || renderingOf(match.route!) === "server");
      const payload = isLive ? { ...given, shareImage: await liveShareImage(joinLocale(match.path, match.locale, i18n), card, files?.shareKey) } : given;
      const router = new AppRouter(config, match, payload, state);
      const page = router.match;
      const url = joinLocale(match.path, match.locale, i18n);
      await downloadPageAndTexts(page.route, page.locale);
      const hasData = Boolean(loadLayout || page.route?.module?.load);

      const isInBrowser = page.route !== null && !page.error && renderingOf(page.route) === "browser";
      const { html, css, lazy, fonts } = isInBrowser
        ? { html: "", css: shellCss(), lazy: [], fonts: [] }
        : await renderWhenReady(() => RouterHost(router, layout, ErrorView), style, pageCss());

      const texts = page.route && files?.texts[page.route.pattern];
      const needed = [...((page.route && files?.pages[page.route.pattern]) ?? []), ...(texts?.[page.locale] ?? texts?.[""] ?? []), ...lazy.flatMap((id) => files?.lazy[id] ?? [])];
      const data = embedPayload({ url, ...payload, ...(lazy.length && { lazy }) });
      const tags = state.isWaiting ? [] : buildHead(page, app);
      const noindex = tags.some(({ attrs }) => attrs?.name === "robots");
      const head = (state.isWaiting ? shellHead(page) : renderHead(tags)) + feed + (isInBrowser ? START_SCRIPT : START_SCRIPT_WITH_HTML) + preloadFonts(fonts) + preloadTags(needed, files?.template) + styleTag(css) + (state.isWaiting ? "" : data);
      return { html, css, data, hasData, noindex, head, lang: page.locale };
    },
  };

  /** What notFound() and redirect() mean. Anything else is an error. */
  const leaving = (e: unknown, match: MatchedRoute): PagePayload => {
    if (e instanceof NotFoundError) return { status: 404 };
    if (!(e instanceof RedirectError)) throw e;
    return { status: 200, redirect: e.href.startsWith("/") ? inSite(e.href, match.locale) : e.href, redirectStatus: e.status };
  };
  const inSite = (href: string, locale: string): string => {
    const [, path, rest] = /^([^?#]*)(.*)$/.exec(href)!;
    return withBase(joinLocale(path, locale, i18n)) + rest;
  };
  /** A meta() that reads data has to wait; the browser fills it in when the page is there. */
  const shellHead = (page: ActivePage): string =>
    typeof page.route?.module?.meta === "object" ? renderHead(buildHead(page, app)) : `<title>${escapeHtml(site?.name ?? "")}</title>`;

  const answer = createRequestHandler(parts);

  const cardOf = async ({ route }: MatchedRoute): Promise<ShareCard | null> => {
    const card = route && (await downloadPage(route)).shareImage;
    if (!card) return null;
    if (typeof card !== "object" || typeof card.draw !== "function") throw new Error(`${route.file}: shareImage has to be made with shareCard() of "compose-typescript/share-image".`);
    return card;
  };
  const draw = async (card: ShareCard, match: MatchedRoute, data: unknown, readFile: (address: string) => Promise<Uint8Array>): Promise<Uint8Array> => {
    await downloadPageAndTexts(match.route, match.locale);
    return card.draw({ params: match.params, locale: match.locale, data }, { style, readFile });
  };
  /** For hosts where the function does not have the files of the site next to it. The address comes from the settings, and never from a visitor. */
  const readFromSite = async (address: string): Promise<Uint8Array> => {
    if (!site?.url || !/^\/(?!\/)/.test(address)) throw new Error("it is not a file of this site");
    const response = await fetch(new URL(address, site.url), { signal: AbortSignal.timeout(FILE_TIMEOUT_MS), redirect: "error" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return new Uint8Array(await (await readBody(response, MOST_FILE_BYTES)).arrayBuffer());
  };
  const answerShareImage = createShareImageAnswer(app, parts, i18n, async (match, load, readFile) => {
    const card = await cardOf(match);
    const loaded = card && ((await load(AbortSignal.timeout(LOAD_TIMEOUT_MS))) as { data: unknown } | null);
    return loaded ? draw(card, match, loaded.data, readFile) : null;
  }, readFromSite);

  const hasLiveSitemap = () => routes.some((r) => typeof r.module?.sitemap === "function" && renderingOf(r) === "server");
  const entriesOf = (exported: string[]): SitemapEntry[] => {
    const onServer = routes.filter((r) => renderingOf(r) === "server" && !isDynamic(r)).flatMap((r) => localized(r.pattern).map((l) => l.url));
    return [...exported, ...onServer].flatMap((url): SitemapEntry[] => {
      const match = resolve(url);
      const { meta, sitemap } = match.route!.module ?? {};
      // The build already left out exported pages that say noindex. A page made per request has no data here, so only a plain object counts.
      if (sitemap === false || (typeof meta === "object" && metaOf({ ...match, data: undefined }).noindex)) return [];
      return [{ url, alternates: localized(match.path) }];
    });
  };
  /** Pages with a name in brackets, of which only the app knows which there are. */
  const liveEntries = async (signal: AbortSignal): Promise<SitemapEntry[]> => {
    const lists = routes.filter((r) => renderingOf(r) === "server" && isDynamic(r)).flatMap((route) => {
      const list = route.module?.sitemap;
      return typeof list !== "function" ? [] : i18n.locales.map(async (locale) => (await list({ locale, signal })).map(({ params, lastModified }): SitemapEntry => {
        const path = fillPattern(route, params);
        return { url: joinLocale(path, locale, i18n), lastModified, alternates: localized(path) };
      }));
    });
    return (await Promise.all(lists)).flat();
  };

  return {
    // Asked for after the pages were read, because only then every theme is known.
    get colors() { return barColorsOf(addDesignSystems(createRegistry(style))); },
    locales: i18n.locales,
    pathOf: (pathname) => resolve(pageAddress(stripBase(pathname))).path,

    async listRoutes() {
      await downloadAll();
      for (const route of routes) {
        if (route.module?.shareImage && renderingOf(route) === "browser") {
          throw new Error(`${route.file} has a shareImage, but is made in the browser, and nobody draws it there. Give it another rendering, or say image in meta().`);
        }
        if (route.module?.actions && renderingOf(route) !== "server") {
          throw new Error(`${route.file} has actions, but is not made per request. Hosts do not take a form for a finished file. Add: export const rendering = "server";`);
        }
      }
      return routes.map((route) => ({
        pattern: route.pattern, file: route.file, rendering: renderingOf(route), addresses: patternSource(route, i18n),
      }));
    },

    siteUrl: site?.url,
    get hasShareImages() { return routes.some((route) => typeof route.module?.shareImage === "object"); },

    async drawShareImage(url, payload, readFile) {
      const match = resolve(url);
      const card = match.status === 200 && payload.status === 200 ? await cardOf(match) : null;
      return card && { picture: await draw(card, match, payload.data, readFile), width: card.width, height: card.height };
    },

    renderShell(files) {
      if (routes.every((route) => renderingOf(route) !== "browser")) return null;
      const head = `<title>${escapeHtml(site?.name ?? "")}</title>${feed}${START_SCRIPT}${files ? preloadScript(routes, i18n, files) : ""}` +
        styleTag(shellCss());
      return { html: "", head, lang: i18n.locales[0] };
    },

    async listPages() {
      await downloadAll();
      const urls: string[] = [];
      const skipped: string[] = [];
      for (const route of routes) {
        if (route.pattern === "/404" || renderingOf(route) === "server") continue;
        const staticPaths = route.module?.staticPaths;
        if (isDynamic(route) && typeof staticPaths !== "function") {
          skipped.push(route.pattern);
          continue;
        }
        for (const locale of i18n.locales) {
          const params: Params[] = typeof staticPaths === "function" && isDynamic(route)
            ? await staticPaths({ locale, signal: AbortSignal.timeout(LOAD_TIMEOUT_MS) })
            : [{}];
          for (const p of params) urls.push(joinLocale(fillPattern(route, p), locale, i18n));
        }
      }
      // A page with a name in brackets may list an address that another page answers.
      return { urls: [...new Set(urls)], skipped };
    },

    async loadPayload(url) {
      const match = resolve(url);
      const signal = AbortSignal.timeout(LOAD_TIMEOUT_MS);
      const [payload, shared] = await Promise.all([parts.loadData(match, signal), parts.loadLayout(match.locale, signal)]);
      return { ...payload, ...shared };
    },

    renderPage: (url, payload, files) => parts.render(resolve(url), payload, files),

    siteFiles(urls) {
      const files: Record<string, string> = {};
      if (!site?.url) return files;
      if (urls) {
        if (!hasLiveSitemap()) files["sitemap.xml"] = renderSitemap(site, entriesOf(urls));
        files["robots.txt"] = renderRobots(site);
      }
      if (site.rss) files["rss.xml"] = renderRss(site, site.rss);
      return files;
    },

    async handle(request, files, onError, around) {
      const moved = redirectToOneSlash(request);
      if (moved) return moved;
      if (site?.url && request.method === "GET" && stripBase(new URL(request.url).pathname) === "/sitemap.xml" && !around?.thrown) {
        await downloadAll();
        if (hasLiveSitemap()) {
          const signal = AbortSignal.any([request.signal, AbortSignal.timeout(LOAD_TIMEOUT_MS)]);
          return new Response(renderSitemap(site, [...entriesOf(files.exported ?? []), ...(await liveEntries(signal))]), {
            headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" },
          });
        }
      }
      const path = stripBase(new URL(request.url).pathname);
      if (path.endsWith(SHARE_IMAGE_FILE)) {
        const report = (error: unknown) => (onError ? tell(null, error, "compose", true, onError) : console.error(`${path} could not be drawn:`, error));
        return answerShareImage(request, resolve(pageAddress(path)), files, report, around);
      }
      return answer(request, files, onError, around);
    },
    fillTemplate,
  };
};
