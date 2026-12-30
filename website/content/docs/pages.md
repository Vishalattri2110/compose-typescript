---
title: Pages and data
description: Every file in the pages folder is a page. It can load its data while the site is built.
---
## Addresses

The place of a file is its address.

| File | Address |
|---|---|
| `pages/index.ts` | `/` |
| `pages/about.ts` | `/about` |
| `pages/projects/index.ts` | `/projects` |
| `pages/projects/[slug].ts` | `/projects/anything` |
| `pages/404.ts` | shown for unknown addresses, in the language of the address |

A fixed name wins over one in brackets. The folder must be called `pages`, and the glob in `createApp()` decides which files count.

## What a page exports

```ts src/pages/projects/[slug].ts
import { notFound, type LoadContext, type PageMetaBuilder, type PageProps } from "compose-typescript";
import { Text } from "compose-typescript/ui";
import { findProject, listProjects } from "../../data/projects.ts";

export const staticPaths = async () => (await listProjects()).map(({ slug }) => ({ slug }));

export const load = async ({ params, signal }: LoadContext) =>
  (await findProject(params.slug, signal)) ?? notFound();

export const meta: PageMetaBuilder<typeof load> = ({ data }) => ({
  title: data.name,
  description: data.summary,
});

const ProjectPage = ({ data }: PageProps<typeof load>) => {
  Text(data.name, { as: "h1" });
  Text(data.summary, { as: "p" });
};
export default ProjectPage;
```

- The default export is the composable of the page.
- `load()` gets the data.
- `meta` is the title, the description, and what else belongs in the head. It is an object, or a function when it needs the data.
- `actions` says what the server does with a [form of the page](/docs/forms#sent-to-the-page-itself).
- `staticPaths()` lists the pages of a file with brackets in its name. Without it, the build does not know them and skips the file with a warning.

## Data at build time

`load()` runs while building, once for every page, and in the dev server. In the browser bundle the plugin replaces it with nothing, and what only `load()` used goes with it: imports, and values at the top of the file such as a connection to a database. The texts and the highlighter of this site are never downloaded, for example. `loadLayout` in `createApp({ ... })` works the same way.

What the page itself uses as well has to stay, and so does a line of its own, such as `database.connect()`. Code like that belongs in [`src/server/`](/docs/server), which never gets into the browser.

The result is written into the HTML. When someone follows a link, only a small `data.json` is fetched.

Two rules follow from this:

- The result has to survive JSON. A `Date` or an object of a class does not come back as it was. Return texts, numbers, lists, and plain objects.
- Write it as `export const load` or `export function load` in the page itself, so that the plugin finds it.

Call `notFound()` for data that does not exist, and `redirect("/elsewhere")` to go to another page. Neither returns, so nothing after them runs. On a static host a redirect becomes a small page that forwards at once. What comes after the `?` goes along, unless the new address has a `?` or `#` of its own. In a page made per request, `load()` sees the query and decides that itself.

## The same on both sides

The first composition in the browser has to give the same elements as the exported HTML. The framework then takes over the elements that are there. If something differs, those elements are made anew, and the page flickers.

So do not use the current time, a random number, or `window` while composing. The build runs on another day and on another computer. Use an effect: it runs in the browser only, after the page was taken over. `rememberToday()` from `compose-typescript/date` works like this.

## Layout

`layout` goes around every page and stays when the page changes. A menu keeps its state and scroll position.

```ts src/main.ts
import { Column, createApp } from "compose-typescript";
import { loadMenu } from "./data/menu.ts";
import { Footer, Header } from "./layout.ts";

export default createApp({
  pages: import.meta.glob("./pages/**/*.ts"),
  loadLayout: () => loadMenu(),
  layout: (page, menu) => {
    Header(menu);
    Column({ as: "main" }, page);
    Footer();
  },
  site: { name: "Hulu", url: "https://example.com", image: "/share.jpg" },
});
```

When a page is shown, the focus moves to the `<main>` of the page, so a screen reader starts there. Make sure there is one.

## Links

`Link` makes a real `<a>`. It fetches its page when the pointer or the focus is on it, so the page is often there before the click. With data saver on, nothing is fetched early.

- `rememberRoute()` gives the path and the values from the brackets.
- `rememberQuery("tab")` gives a value of the query, and follows it. It is empty in exported HTML, because that file is the same for every query.
- `LocalRouter.current.navigate("/projects")` goes to a page from code, in the first language. `navigate(router.href("/projects"))` stays in the language of the page.
- `LocalRouter.current.back()` goes to the page before this one, for a button in the page. Whoever came through a link from elsewhere has none, and goes to the first page instead, or to the one you name: `back(router.href("/projects"))`.
- `rememberNavigationBlocker(hasChanges)` asks before someone leaves a page with unsaved changes, also for the back button.

## Search engines

With `site.url` set, the build writes `sitemap.xml` and `robots.txt`, and every page gets its canonical address and tags for sharing. `meta` takes `noindex` for pages that should not be found, and `jsonLd` for structured data. `export const sitemap = false` keeps a page out of `sitemap.xml`. Sites that show a shared page also want to know its language with a country (`og:locale`). `pt-BR` says both; for a language without one, name it with `site: { ogLocales: { ja: "ja_JP" } }`.

By default `robots.txt` allows every path. To ask crawlers to skip some paths, add `robots: { disallow: ["/drafts/", "/search"] }` to `site`. Start each path with `/` and leave out the base. With a base of `/shop/`, the first rule becomes `Disallow: /shop/drafts/`. Crawlers look for `/robots.txt` at the root of the domain, so if your app lives in a subfolder, include the generated rules in the file at the root. These rules do not change the sitemap.

A rule covers what begins with it, so a site in several languages lists every one: `/drafts/` and `/id/drafts/`. To keep a page out of search results, use `noindex` and do not list it here: a crawler that skips the page never sees the `noindex`, and may still show the address when others link to it.

A page with a name in brackets and `rendering = "server"` lists its addresses itself. `sitemap.xml` is then made when a search engine asks for it:

```ts src/pages/products/[slug].ts
import { type SitemapPaths } from "compose-typescript";
import { listProducts } from "../../data/products.ts";

export const rendering = "server";
export const sitemap: SitemapPaths = async () => (await listProducts()).map(({ slug, changedAt }) => ({ params: { slug }, lastModified: changedAt }));
```

A site in a folder, such as `example.com/docs/`, needs the `base` option of Vite. `Link` adds it to addresses, and `publicUrl("/logo.svg")` does the same for files in the public folder.

## RSS

For a blog or release notes, set `site.url` and list the posts in `site.rss`, newest first. The build writes `rss.xml` and adds a link to it in the head of every page, so a feed reader can find it.

```ts src/main.ts
import { createApp } from "compose-typescript";

export default createApp({
  pages: import.meta.glob("./pages/**/*.ts"),
  site: {
    name: "Field notes", url: "https://example.com",
    rss: import.meta.env.SSR ? {
      description: "Notes from the garden",
      items: [{ path: "/notes/peas", title: "The first peas", published: "2026-06-01" }],
    } : undefined,
  },
});
```

The check for `import.meta.env.SSR` keeps the list out of the browser download. Each post needs a title and a path starting with `/`. Include the language if it is in the address, and leave out the Vite base. With a base of `/garden/`, the feed above is at `https://example.com/garden/rss.xml`.

A post can also have a `description` and a publication date in `published`. A day means midnight UTC. For an exact time, include the time zone, as in `2026-06-01T08:00:00+02:00`.
