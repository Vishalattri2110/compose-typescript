import { DEFAULT_I18N, type I18nConfig } from "../i18n/locale.ts";
import type { RouterConfig } from "../router/load-page.ts";
import type { PagePayload, PageRendering, ServerLoadContext } from "../router/page.ts";
import type { ErrorScreen, Layout } from "../router/router-host.ts";
import { buildRoutes } from "../router/routes.ts";
import { onErrorReport } from "../runtime/error-report.ts";
import { setErrorLog, type ErrorHandler } from "../runtime/failures.ts";
import { setBreakpoints, type Breakpoints } from "../style/breakpoints.ts";
import type { PageStyle } from "../style/page-css.ts";
import type { BarColors } from "./bar-colors.ts";
import type { RequestCookies } from "./cookies.ts";
import type { HeadConfig, SiteConfig } from "./head.ts";
import { createServerApp } from "./server-app.ts";
import { startInBrowser } from "./start-in-browser.ts";
import type { BuiltFiles, RenderedPage } from "./template.ts";

export interface AppOptions<L = undefined> extends PageStyle {
  /**
   * import.meta.glob("./pages/**\/*.ts") downloads the code of a page when it is opened.
   * With { eager: true } everything is in the first download.
   */
  pages: Record<string, unknown>;
  layout?: Layout<L>;
  /**
   * Data for the layout, e.g. footer content. Runs in the dev server and at build time, and for every request on "server"
   * pages. It does not see the request: what depends on the visitor belongs in the load() of a page.
   */
  loadLayout?: (context: { locale: string; signal: AbortSignal }) => Promise<L> | L;
  i18n?: I18nConfig;
  site?: SiteConfig;
  /** Widths of the screen for Modifier.sm() to xl() and everything built on them. Default: 640, 768, 1024, and 1280 */
  breakpoints?: Breakpoints;
  /** Shown when a page or its data fails to load or the page cannot be composed, also by the server. */
  error?: ErrorScreen;
  /**
   * Hears about every error, in the browser and on the server, for services that collect them:
   * `onError: (error) => Sentry.captureException(error)`. Errors are still written to the console.
   */
  onError?: ErrorHandler;
  /**
   * How pages are made that do not export `rendering` themselves:
   * - "export" (default) writes one HTML file per page.
   * - "server" makes them for every request, with the handler that the build writes.
   * - "browser" exports a single empty shell that renders in the browser, for apps whose content depends on who is signed in.
   */
  rendering?: PageRendering;
}

export interface PageInfo {
  pattern: string;
  /** Name in `pages`. */
  file: string;
  rendering: PageRendering;
  /** Regular expression for its addresses, in every language. */
  addresses: string;
}

/** What only the host knows about a request. */
export interface RequestOrigin {
  /** The IP address of the visitor. */
  clientAddress?: string | null;
  /** The bytes of a file of the site, for pictures and fonts in share images. By default they are asked for at the public address of the site. */
  readFile?: (address: string) => Promise<Uint8Array>;
}
export interface AroundRequest extends RequestOrigin {
  cookies?: RequestCookies;
  get?: ServerLoadContext["get"];
  /** Middleware did not let the request through: redirect(), notFound(), or an error. */
  thrown?: { error: unknown };
}

/** Used by the Vite plugin for HTML export and the dev server, and by the request handler of the build. */
export interface ComposeApp {
  /** For the manifest of an installable app. */
  readonly colors: BarColors;
  readonly locales: string[];
  listRoutes(): Promise<PageInfo[]>;
  /** HTML without a page in it, for addresses whose page is rendered in the browser. null when every page has HTML. */
  renderShell(files?: BuiltFiles): RenderedPage | null;
  /** Addresses that get an HTML file. */
  listPages(): Promise<{ urls: string[]; skipped: string[] }>;
  loadPayload(url: string): Promise<PagePayload>;
  renderPage(url: string, payload: PagePayload, files?: BuiltFiles): Promise<RenderedPage & { hasData: boolean; noindex: boolean }>;
  /** The public address of the site, if it was said. */
  readonly siteUrl: string | undefined;
  /** Whether a page has a card that somebody has to draw. */
  readonly hasShareImages: boolean;
  /** The card of an exported page as a PNG, or null when it has none. */
  drawShareImage(url: string, payload: PagePayload, readFile: (address: string) => Promise<Uint8Array>): Promise<{ picture: Uint8Array; width: number; height: number } | null>;
  /**
   * Companion files at the site root. `urls` are the exported pages that may be found. Omit them for a browser-only app, which can
   * have RSS but no crawler files.
   */
  siteFiles(urls?: string[]): Record<string, string>;
  /** Where a page is in `pages`, for any address of it: without the folder of the site, the language, and what stands for its data. */
  pathOf(pathname: string): string;
  /** Answers one request with a page or its data. `around` comes from the middleware of src/server.ts. */
  handle(request: Request, files: BuiltFiles, onError?: ErrorHandler, around?: AroundRequest): Promise<Response>;
  fillTemplate(template: string, page: RenderedPage): string;
}

/** What createApp() returns. Make it the default export of `src/main.ts`, where the build finds it. What is in it is for the build alone. */
export interface CreatedApp {}

export interface BuiltApp extends ComposeApp, CreatedApp {
  /** Where errors are written that an ErrorBoundary took while a page was made. The default is the console. */
  setErrorLog(write: (error: unknown) => void): void;
}

/** Everything both sides need, with the defaults filled in. */
export interface AppParts extends HeadConfig {
  config: RouterConfig;
  layout: Layout<any>;
  loadLayout?: AppOptions<any>["loadLayout"];
  style: PageStyle;
  error?: ErrorScreen;
}

/** false in the browser bundle of a build, so everything only the server needs is dropped from it. */
const HAS_SERVER_CODE = import.meta.env.SSR || !import.meta.env.PROD;

/** The dev server runs the file of the app again after every edit, so the listener of the previous run has to go. */
let stopListening: (() => void) | undefined;

/** createApp() with the inside of what it returns, for the framework and its tests. */
export const buildApp = <L = undefined>(options: AppOptions<L>): BuiltApp => {
  const { pages, layout = (page) => page(), loadLayout, i18n = DEFAULT_I18N, site, theme, themes, globalStyles, breakpoints, error, onError, rendering } = options;
  const routes = buildRoutes(pages, rendering);
  const parts: AppParts = { config: { routes, i18n, hasLayoutData: Boolean(loadLayout) }, layout, loadLayout, i18n, site, error, style: { theme, themes, globalStyles } };
  setBreakpoints(breakpoints);

  stopListening?.();
  stopListening = onError && onErrorReport((report) => onError(report.error, report));

  if (typeof document !== "undefined") {
    const container = document.getElementById("app");
    if (!container) throw new Error('index.html needs a <div id="app"></div>.');
    void startInBrowser(container, parts);
  }
  return HAS_SERVER_CODE ? Object.assign(createServerApp(parts), { setErrorLog }) : ({} as BuiltApp);
};

export const createApp: <L = undefined>(options: AppOptions<L>) => CreatedApp = buildApp;
