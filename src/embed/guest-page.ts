import { LocalLocale } from "../i18n/locale.ts";
import { loadTranslations } from "../i18n/translations.ts";
import { LocalRouter, type Router } from "../router/router.ts";
import { isScriptAddress } from "../router/urls.ts";
import type { Content } from "../runtime/composer.ts";
import { CompositionLocalProvider } from "../runtime/composition-local.ts";
import { DisposableEffect } from "../runtime/effects.ts";
import { remember } from "../runtime/remember.ts";

/** Whether going back stays on this site. Browsers without the first only know how the page was opened. */
const canGoBack = (): boolean =>
  (globalThis as { navigation?: { canGoBack?: boolean } }).navigation?.canGoBack ?? document.referrer.startsWith(`${location.origin}/`);

/**
 * The addresses belong to the page around. Links are ordinary ones here: the browser opens them, or whatever listens on that page. There
 * is no load(), so there is nothing to fetch early or again.
 */
export const guestRouter = (locale: string): Router => {
  const navigate: Router["navigate"] = (address, { replace } = {}) => {
    // It may come from an attribute that somebody else has written.
    if (isScriptAddress(address)) throw new Error("navigate() does not accept a javascript: address");
    if (replace) location.replace(address);
    else location.assign(address);
  };
  return {
    get match() { return { path: location.pathname, locale, params: {}, route: null, status: 200 } as const; },
    locale, locales: [locale], direction: "forward", isNavigating: false,
    query: (name) => new URLSearchParams(location.search).get(name),
    href: (path) => path,
    navigate,
    back: (fallback = "/") => (canGoBack() ? history.back() : navigate(fallback, { replace: true })),
    prefetch: () => {},
    refresh: async () => {},
    retry: () => location.reload(),
    setPageTransition: () => () => {},
  };
};

/** What createApp() would provide: a router, so Link() works, and the language of the page with its texts. */
export const GuestPage = (element: Element, content: Content): void => {
  const locale = remember(() => element.closest("[lang]")?.getAttribute("lang") || LocalLocale.current);
  const router = remember(() => guestRouter(locale));
  // The default language shows until they are there, and stays when they cannot be downloaded.
  DisposableEffect(locale, () => void loadTranslations(locale).catch(() => {}));
  CompositionLocalProvider([LocalRouter.provides(router), LocalLocale.provides(locale)], content);
};
