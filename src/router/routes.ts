import { splitLocale, type I18nConfig } from "../i18n/locale.ts";
import type { PageModule, PageRendering, Params } from "./page.ts";

/** One entry of import.meta.glob() without `eager`. In builds the plugin adds what has to be known before the download. */
export interface PageLoader {
  (): Promise<unknown>;
  hasLoad?: boolean;
  rendering?: PageRendering;
}
export interface Route {
  pattern: string;
  segments: string[];
  /** Name in `pages`, e.g. "./pages/blog/[slug].ts". */
  file: string;
  /** null while the code of a lazy page is not there yet. */
  module: PageModule | null;
  loader: PageLoader | null;
  downloading: Promise<PageModule> | null;
  /** For pages that do not say it themselves. */
  defaultRendering: PageRendering;
}
/** The page that belongs to an address. */
export interface RouteMatch {
  /** Path without base and language prefix. */
  path: string;
  locale: string;
  params: Params;
  /** The file of the page. `pattern` is its address with names in brackets: "/blog/[slug]". null when no file fits, and there is no 404.ts either. */
  route: { readonly pattern: string; readonly file: string } | null;
  status: 200 | 404;
}
/** The same with all that the framework knows about the file. */
export interface MatchedRoute extends RouteMatch {
  route: Route | null;
}

/** "[...slug]" stands for one part or more, up to the end of the address. */
const isRest = (segment: string): boolean => segment.startsWith("[...");

/** Part by part, a fixed name comes before "[one]", and that before "[...rest]". */
export const inOrder = <R extends { file: string; segments: string[] }>(routes: R[]): R[] => {
  if (import.meta.env.DEV || import.meta.env.SSR) for (const { file, segments } of routes) {
    if (segments.some((s) => s.startsWith("[["))) throw new Error(`${file}: there are no double brackets. For the address without a rest, add an index.ts next to [...rest].ts.`);
    if (segments.slice(0, -1).some(isRest)) throw new Error(`${file}: a name such as [...rest] takes everything up to the end of the address, so nothing can come after it.`);
  }
  const rank = ({ segments }: R) => segments.map((s) => (isRest(s) ? 2 : s.startsWith("[") ? 1 : 0)).join("");
  return routes.sort((a, b) => rank(a).localeCompare(rank(b)));
};

/** "./pages/blog/[slug].ts" becomes "/blog/[slug]" */
export const buildRoutes = (pages: Record<string, unknown>, defaultRendering: PageRendering = "export"): Route[] => {
  const routes = Object.entries(pages).map(([file, page]): Route => {
    // The plugin finds pages by this folder. In another one, load() would become part of the browser bundle.
    if ((import.meta.env.DEV || import.meta.env.SSR) && !/(^|\/)pages\//.test(file)) throw new Error(`Pages have to be in a folder named "pages". Got ${file}.`);
    const segments = file.replace(/^.*?\/pages\//, "").replace(/\.tsx?$/, "").split("/");
    if (segments.at(-1) === "index") segments.pop();
    const isLazy = typeof page === "function";
    return {
      pattern: `/${segments.join("/")}`, segments, file, downloading: null, defaultRendering,
      module: isLazy ? null : (page as PageModule), loader: isLazy ? (page as PageLoader) : null,
    };
  });
  return inOrder(routes);
};

export const renderingOf = (route: Route): PageRendering =>
  route.module?.rendering ?? route.loader?.rendering ?? route.defaultRendering;

export const isDynamic = (route: Route): boolean => route.pattern.includes("[");

/** Whoever looks up a file with the value stays in the folder: no empty part, none that leads up, and no slash that hides in one. */
const isPlainPart = (part: string): boolean => !/^\.{0,2}$|[/\\\0]/.test(part);

export const fillPattern = (route: Route, params: Params): string =>
  route.pattern.replace(/\[(\.{3})?(\w+)\]/g, (_, rest, name) => {
    const value: unknown = params[name];
    if (!rest) {
      if (typeof value === "string" && /[/\\]/.test(value)) throw new Error(`${route.file}: ${name} cannot be ${JSON.stringify(value)}, because it has a slash. Name the file [...${name}].ts for addresses with several parts.`);
      return encodeURIComponent(value as string);
    }
    const parts = typeof value === "string" ? value.split("/") : [];
    // The last three are files of the framework, so a page cannot have such an address.
    if (!parts.length || !parts.every(isPlainPart) || /^(data\.json|index\.html|share-image\.png)$/.test(parts.at(-1)!)) {
      throw new Error(`${route.file}: ${name} cannot be ${JSON.stringify(value)}. It needs one part or more with a slash between them, such as "guides/first-steps".`);
    }
    return parts.map(encodeURIComponent).join("/");
  });

/** Several slashes in a row count as one. As the start of a link, "//name" would lead to another site. */
export const normalizePath = (path: string): string =>
  path.replace(/\/{2,}/g, "/").replace(/\/index\.html$/, "/").replace(/\/$/, "") || "/";

export const matchSegments = (route: Pick<Route, "segments">, parts: string[]): Params | null => {
  const { segments } = route;
  if (isRest(segments.at(-1) ?? "") ? parts.length < segments.length : parts.length !== segments.length) return null;
  const params: Params = {};
  try {
    for (const [i, segment] of segments.entries()) {
      if (isRest(segment)) {
        const rest = parts.slice(i).map((part) => decodeURIComponent(part));
        if (!rest.every(isPlainPart)) return null;
        params[segment.slice(4, -1)] = rest.join("/");
      } else if (segment.startsWith("[")) {
        const part = decodeURIComponent(parts[i]);
        // "/files/secret%2Fa" would be one part here, and two for middleware on "/files/secret/**".
        if (!isPlainPart(part)) return null;
        params[segment.slice(1, -1)] = part;
      } else if (segment !== parts[i]) return null;
    }
  } catch {
    return null; // malformed percent-encoding
  }
  return params;
};

export const notFoundMatch = (routes: Route[], match: Pick<MatchedRoute, "path" | "locale">): MatchedRoute => ({
  path: match.path,
  locale: match.locale,
  params: {},
  route: routes.find((r) => r.pattern === "/404") ?? null,
  status: 404,
});

export const matchRoute = (routes: Route[], url: string, i18n: I18nConfig): MatchedRoute => {
  const { locale, path: rest } = splitLocale(normalizePath(url), i18n);
  const path = normalizePath(rest);
  const parts = path.split("/").filter(Boolean);
  // That one is never found by its address, also when "[...rest]" would take it.
  if (path !== "/404") for (const route of routes) {
    const params = matchSegments(route, parts);
    if (params) return { path, locale, params, route, status: 200 };
  }
  return notFoundMatch(routes, { path, locale });
};
