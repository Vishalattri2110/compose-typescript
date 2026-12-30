import { afterEach, describe, expect, it } from "vitest";
import { readPageFacts } from "../src/dev/button/page-facts.ts";
import { CompositionLocalProvider, renderComposable, type Composition } from "../src/framework.ts";
import { LocalRouter, type AppRouter } from "../src/router/router.ts";
import { buildRoutes, type Route } from "../src/router/routes.ts";
import { Text } from "../src/ui/index.ts";

let app: Composition | null = null;
afterEach(() => {
  app?.dispose();
  app = null;
});
const factsOf = (page: unknown, byDefault?: Route["defaultRendering"]) => {
  const [route] = buildRoutes({ "./pages/blog/[slug].ts": page }, byDefault);
  app?.dispose();
  app = renderComposable(document.createElement("div"), () => CompositionLocalProvider([LocalRouter.provides({ match: { route } } as unknown as AppRouter)], () => Text("page")));
  return readPageFacts();
};

describe("what the menu says about the page", () => {
  it("tells how it is rendered and what decided that", () => {
    const Page = () => {};
    expect(factsOf({ default: Page }).route).toEqual({ pattern: "/blog/[slug]", rendered: "Once, when you build", why: "the page says nothing else" });
    expect(factsOf({ default: Page, rendering: "server" }).route).toMatchObject({ rendered: "On the server, for every request", why: 'pages/blog/[slug].ts says rendering = "server"' });
    expect(factsOf({ default: Page }, "browser").route).toMatchObject({ rendered: "In the browser", why: 'createApp({ rendering: "browser" }) says so for all pages' });
    expect(factsOf(() => Promise.resolve({})).route).toMatchObject({ rendered: "Not known" });
  });

  it("counts the composables that are there", () => {
    const { composables, runs, skips } = factsOf({ default: () => {} });
    expect([composables > 0, runs === composables, skips]).toEqual([true, true, 0]);
  });
});
