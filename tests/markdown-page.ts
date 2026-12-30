import { CompositionLocalProvider, flushSync, LocalRouter, renderComposable, renderToString, type Composition, type Content } from "../src/framework.ts";
import { AppRouter } from "../src/router/router.ts";
import { matchRoute } from "../src/router/routes.ts";

const i18n = { locales: ["en", "ar"] };
const router = new AppRouter({ routes: [], i18n }, matchRoute([], "/ar", i18n), { status: 200 });
/** Links need a router. This one is on the Arabic page "/ar", so a link that goes through it can be seen. */
export const routed = (content: Content): Content => () => CompositionLocalProvider([LocalRouter.provides(router)], content);

const open: { app: Composition; box: HTMLElement }[] = [];
/** With `html`, that is taken over as it is on the page. */
export const showPage = (content: Content, html?: string): HTMLElement => {
  const box = document.createElement("div");
  if (html !== undefined) box.innerHTML = html;
  document.body.append(box);
  open.push({ app: renderComposable(box, routed(content)), box });
  flushSync();
  return box;
};
export const closePages = (): void => {
  for (const { app, box } of open.splice(0)) {
    app.dispose();
    box.remove();
  }
};
export const exported = (content: Content) => renderToString(routed(content));
