import type { Group } from "../../runtime/composer.ts";
import { withObserver } from "../../runtime/state.ts";
import { renderingOf, type Route } from "../../router/routes.ts";
import { isComposable, rootsOf } from "../panel/composables.ts";
import { findRouter } from "../panel/page-view.ts";

export interface PageFacts {
  /** Null without a router, or when no page fits the address. */
  route: { pattern: string; rendered: string; why: string } | null;
  composables: number;
  runs: number;
  skips: number;
}

const RENDERED = { export: "Once, when you build", server: "On the server, for every request", browser: "In the browser" } as const;
const DEFAULTS = {
  export: "the page says nothing else", server: 'createApp({ rendering: "server" }) says so for all pages', browser: 'createApp({ rendering: "browser" }) says so for all pages',
} as const;
const factsOf = (route: Route): PageFacts["route"] => {
  const { pattern, file, module, loader, defaultRendering } = route;
  const own = module?.rendering ?? loader?.rendering;
  // A page that failed on the server may never have been downloaded.
  if (!own && !module) return { pattern, rendered: "Not known", why: `the code of ${file.replace(/^\.\//, "")} is not here` };
  return { pattern, rendered: RENDERED[renderingOf(route)], why: own ? `${file.replace(/^\.\//, "")} says rendering = "${own}"` : DEFAULTS[defaultRendering] };
};

export const readPageFacts = (): PageFacts => {
  const router = findRouter();
  const route = router && withObserver(null, () => router.match.route);
  const facts: PageFacts = { route: route && factsOf(route), composables: 0, runs: 0, skips: 0 };
  const visit = (g: Group): void => {
    if (isComposable(g)) {
      facts.composables++;
      facts.runs += g.runs;
      facts.skips += g.skips;
    }
    for (const child of g.children) visit(child);
  };
  for (const root of rootsOf()) visit(root);
  return facts;
};
