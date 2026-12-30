import { LocalLocale } from "../i18n/locale.ts";
import { LocalRouter, type Router } from "../router/router.ts";
import type { Content } from "../runtime/composer.ts";
import { CompositionLocalProvider } from "../runtime/composition-local.ts";
import { mutableStateOf } from "../runtime/state.ts";

/** The addresses belong to the page around. Links are ordinary ones here: the browser opens them, or whatever listens on that page. */
const guestRouter = {
  get match() { return { path: location.pathname, locale: "", params: {}, route: null, status: 200 }; },
  query: (name: string) => new URLSearchParams(location.search).get(name),
  href: (address: string) => address,
  navigate: (address: string) => location.assign(address),
  prefetch: () => {},
  hasLazyPages: false,
  isNavigating: mutableStateOf(false),
} as unknown as Router;

/** What createApp() would provide: a router, so Link() works, and the language of the page. */
export const GuestPage = (element: Element, content: Content): void => {
  const locale = element.closest("[lang]")?.getAttribute("lang") || LocalLocale.current;
  CompositionLocalProvider([LocalRouter.provides(guestRouter), LocalLocale.provides(locale)], content);
};
