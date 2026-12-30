---
title: Markdown
description: Texts in Markdown as real elements, known before the page is sent, written by people, or still arriving from an AI.
components: BasicMarkdown
---
Markdown is in `compose-typescript/markdown`. Reading a text and showing it are two steps, so a page can do the first one on the server or while building. The browser then downloads no parser.

> With a look, and the same options, there is a `Markdown` in [Compose UI](ui:/components/markdown) and in [Compose Material](material:/components/markdown).

::example markdown/article

`BasicMarkdown` has no look, apart from the dots and numbers of lists. `modifiers` gives every kind of element one.

## A text that is known before

Read it in `load()`. The page gets the result, which is plain data. On a page that is exported, `load()` runs once while building.

```ts src/pages/about.ts
import { readFile } from "node:fs/promises";
import type { PageProps } from "compose-typescript";
import { allEntities, parseMarkdown } from "compose-typescript/markdown";
import { Markdown } from "compose-typescript/ui/markdown";

export const load = async () => {
  const text = await readFile("content/about.md", "utf8");
  return { article: parseMarkdown(text, { entities: allEntities }) };
};

const AboutPage = ({ data }: PageProps<typeof load>) => Markdown(data.article, { headingLevel: 2 });
export default AboutPage;
```

`headingLevel: 2` makes an `<h2>` of `#`, for a page that has a title of its own.

## A text that is still arriving

::example markdown/growing

`rememberMarkdown(text)` reads in the browser, which adds about 12 kB. When the text only got longer, finished blocks stay the same elements, and only the last one is read and drawn again.

With `growing: true`, marks that are not finished do not appear as signs and go away again: `**bo` is bold already, and a link shows its text until its address is there. Set it to `false` when the text is complete.

## What it knows

| From | What |
|---|---|
| CommonMark 0.31.2 | All of it. The official examples are part of the tests |
| GitHub | Tables, task lists, `~~lines through a text~~`, and addresses without `<` and `>` |

- `example.com` alone is no link, `www.example.com` is. GitHub has the same rule. `linksAddresses: false` leaves all of them as text.
- One tilde stays a tilde, as in `~5 minutes`.
- `&copy;` and the other names of HTML 4 are known. For all 2,125, give `allEntities`. That is 11 kB more in a browser, and nothing in `load()`.
- There are no footnotes, formulas, or alerts yet.

## Texts from strangers

- HTML in a text is shown as it was written. It never becomes part of the page. `components: { html: () => {}, inlineHtml: () => {} }` leaves it out.
- Links may begin with http, https, mailto, and tel, or lead to a place on this site. The text of any other link stays, without a link. `schemes` changes the list. Pictures need http, https, or a path.
- Headings get an `id` from their text. `idPrefix: "comment-12-"` keeps them apart from the ids of your page, and those of two texts from each other.
- Pictures are loaded from where the text says, so their server sees who reads it. To avoid that, replace `image`.

A text can be made to be a lot of work. Reading takes a time that grows with its length and not faster, and there are limits. When one is reached, `limited` of the result says which.

| Limit | Default | What happens then |
|---|---|---|
| `maxLength` | 200,000 letters | The rest is left out |
| `maxDepth` | 100 quotes, lists, or marks inside of each other | The rest is plain text |
| `maxCells` | 50,000 cells in all tables | More rows are plain text |
| `maxReferenceLength` | 200,000 letters from definitions such as `[a]: /address` | More of those links are plain text |
| `maxNodes` | 50,000 paragraphs, items, cells, links, and the like. Code counts for 20, and tables, columns, and tasks for 10 | The rest is one plain paragraph |

An article of 100,000 letters has about 12,000 nodes. For comments and the like, a smaller `maxLength` keeps the page short as well.

## Replace an element

::example markdown/own

`components` takes a composable for each kind of element. It gets what was read, and what is inside of it as content. `headingsOf()` gives the headings for a table of contents, and `textOf()` the plain text, such as for a description.

`highlight` draws code with colors. There is no highlighter in the package, because they are large.

```ts
const Article = (article: MarkdownDocument) => BasicMarkdown(article, {
  highlight: (code, language) => Element("span", { text: code, attrs: { "data-colors": language } }),
});
```

For a design system of your own, make a `Markdown` around `BasicMarkdown`, with your `modifiers` and your table, list, and code as `components`. From `compose-typescript/building-blocks`, `tableNameOf()` and `directionOf()` give what those need for screen readers and for Arabic. Keep options that are objects with `rememberSame()`: it returns the object of the last time while everything in it is the same, so finished blocks of a growing text do not run again.

## For everybody

- A task is a checkbox that cannot be pressed, and its text is its name.
- Wide tables and long lines of code scroll by themselves, also with the keyboard. A table is named after its columns.
- Every paragraph has the direction of its first letter, so Arabic and English can follow each other. `:--` in a table is the start of the line, and `--:` its end.

## Options

::components
