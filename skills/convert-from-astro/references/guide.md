# Coming from Astro

For Astro 5, 6, and 7. What HTML and CSS become is in [html-and-css.md](html-and-css.md).

## One page in both

```astro src/pages/recipes/[id].astro
---
import { getCollection, render } from "astro:content";
import Layout from "../../layouts/Layout.astro";

export async function getStaticPaths() {
  const recipes = await getCollection("recipes");
  return recipes.map((recipe) => ({ params: { id: recipe.id }, props: { recipe } }));
}
const { recipe } = Astro.props;
const { Content } = await render(recipe);
---
<Layout title={recipe.data.title}>
  <h1>{recipe.data.title}</h1>
  <ul>{recipe.data.tags.map((tag) => <li>{tag}</li>)}</ul>
  <Content />
</Layout>
```

```ts src/pages/recipes/[id].ts
import { BasicText, Column, notFound, type LoadContext, type PageMetaBuilder, type PageProps } from "compose-typescript";
import { Article } from "../../components/article.ts";
import { findRecipe, listRecipes } from "../../data/recipes.ts";

export const staticPaths = () => listRecipes().map(({ id }) => ({ id }));
export const load = ({ params }: LoadContext) => findRecipe(params.id) ?? notFound();
export const meta: PageMetaBuilder<typeof load> = ({ data }) => ({ title: data.title });

const RecipePage = ({ data }: PageProps<typeof load>) => {
  BasicText(data.title, { as: "h1" });
  Column({ as: "ul" }, () => {
    for (const tag of data.tags) BasicText(tag, { as: "li" });
  });
  Article(data.blocks);
};
export default RecipePage;
```

The part between the two `---` runs while building, and so does `load()`. The rest of the file is different: in Astro it is gone after the build, here it runs once more in the browser.

## What Astro has and we do not

**A page without JavaScript.** Astro sends HTML and CSS, and JavaScript only for an island. Here every page is complete HTML too, readable before or without a script, but the framework and the code of the whole page come along, also for a page that only shows text. There is no way yet to load the JavaScript of a single part. `lazyComposable()` puts a heavy part into a file of its own, which is fetched once that part is shown. Measure it with `composeTs({ bundleReport: true })`, and tell the person both numbers.

**Markdown.** There is no renderer. The text becomes a list of blocks in `load()`, and a composable shows them.

## Files and data

| In Astro | Here |
|---|---|
| `src/pages/about.astro` | `src/pages/about.ts` |
| `[...slug].astro`, `[...page].astro` | Not there. One file per depth, such as `[folder]/[slug].ts`, that calls the same composable |
| `getStaticPaths()` | `staticPaths()`, which gives only the values of the address. What `props` had comes from `load()` |
| `paginate()` | `staticPaths()` with the numbers, and `load()` cuts the list |
| `Astro.props`, `interface Props` | `data` of the page, options of a composable |
| `Astro.params`, `Astro.url` | `params`, `rememberRoute().path` |
| `getCollection()`, `getEntry()` | A function in `src/data/` that reads the files: `import.meta.glob("../content/*.md", { query: "?raw", import: "default", eager: true })` |
| `schema` of a collection | The same schema of Zod, called where the files are read |
| `render(entry)`, `<Content />` | Blocks made in `load()`, and a composable that shows them |
| An `.mdx` file | A page. Its components are plain calls. Until it is converted, count it in lists and in "next post", or the others change |
| `slug` in the frontmatter, folders that begin with `_` | Work out the address of every file as Astro does, and compare the list with the old `dist` |
| Dates in the frontmatter | A text in `load()`, because a `Date` does not survive JSON. Write it with a fixed language and time zone |
| `getLiveCollection()`, `prerender = false`, `output: "server"` | `export const rendering = "server"` |
| `src/pages/rss.xml.ts`, `@astrojs/sitemap`, `robots.txt.ts` | `site` in `createApp()`, with `url`, `rss`, and `robots` |
| Any other endpoint | `src/api/...ts` with `apiRoute()`. A file that never changes goes into `public/` |
| `Astro.redirect()`, `Astro.cookies` | `redirect()`, `cookies` in `load()` with `rendering = "server"` |
| `Astro.session`, `Astro.locals` | `createSessions()` and `requestValueOf()` from `compose-typescript/server` |
| Actions of `astro:actions` | `actions` with `formAction()`, and `rememberPageForm()` in the page |
| `src/middleware.ts` | `middleware()` in `src/server.ts` |
| `redirects` in the config | A page whose `load()` calls `redirect()` |

## Markup

| In Astro | Here |
|---|---|
| `Layout.astro` with `<html>` and `<head>` | `layout` in `createApp()`, `index.html`, and `meta` of the page |
| `<slot />`, `<slot name="aside">` | `content: () => void`, and `aside?: () => void` |
| `{items.map((item) => <li>{item}</li>)}` | `for (const item of items) Text(item, { as: "li" })` |
| `class:list={["card", { active }]}` | `card.then(isActive ? active : undefined)` |
| `<style>` | `Modifier`. For content of Markdown too: each kind of block has its own |
| `<style is:global>`, `define:vars` | `globalStyles` in `createApp()`, `theme.colors` |
| `set:html` | Nothing. See the end of [html-and-css.md](html-and-css.md) |
| `<Image>`, `<Picture>` of `astro:assets` | `Image`, with `width` and `height`. Nothing makes other sizes while building: prepare them, and name them in `srcSet` |
| `<Font>` | `fonts` in `defineTheme()` |
| `<ClientRouter />` | Nothing. `Link` changes the page without loading it anew |
| `transition:name`, `transition:animate` | `sharedElement({ key })` in a `SharedTransitionLayout`, `PageTransition` |
| `transition:persist` | The `layout` stays by itself |
| `<Code>`, highlighted code | Parts with a color, made in `load()` |

## Scripts and islands

| In Astro | Here |
|---|---|
| `<script>` that looks for elements | State and handlers in the composable. Nothing is looked for |
| `<script is:inline>` against a flash of the wrong theme | `setColorMode()`. The page has that script already. The choice that people made before is lost, so say it |
| `astro:page-load`, `astro:after-swap` | `DisposableEffect(path, ...)` with the path as its key |
| `<Counter client:load />` | `Counter()`. Convert it with the skill for where it comes from |
| `client:idle`, `client:visible`, `client:media` | `lazyComposable()` for a heavy part. It is there from the start, not when it comes into sight |
| `client:only` | The part after an effect has set a state, or a page with `rendering = "browser"` |
| `server:defer` | A `ViewModel` that asks an API route, with a placeholder |
| Stores of `nanostores` between islands | `mutableStateOf()` at the top of a file. The page is one app |

## When to stick with Astro

Keep Astro for a site that is only read, where every kilobyte counts, or that has hundreds of Markdown files with plugins. Converting is worth it when the site is becoming an app, or belongs to one that already is. Say so before you convert anything.
