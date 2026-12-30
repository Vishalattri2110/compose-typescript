---
name: convert-from-astro
description: How to convert pages, layouts, and content collections of an Astro site to compose-typescript, as exported HTML. Use this skill when somebody wants to port, rewrite, migrate, or move .astro files, a blog, documentation, or a landing page made with Astro to compose-typescript, also when they only paste one page and ask for "the same" in it.
license: Apache-2.0
---

# Convert from Astro

An Astro site is mostly pages, content, and layouts, and all of that becomes exported HTML here too. Two things are different, and the person has to know them before you begin: every page here downloads JavaScript, and Markdown has no renderer.

Islands come from somewhere else. For those of React, Vue, or Svelte, read the skill `convert-from-react`, `convert-from-vue`, or `convert-from-svelte` next to this one, and use this one for the page around them.

## How to work

1. **Read the skill `compose-typescript` first.** It has the rules, the call shapes, and the list of all names. It is in `node_modules/compose-typescript/skills/compose-typescript`. This skill only adds what is special about converting. Look up every name there before you use it.
2. **Look at the license of the source.** Converted code is still a work made from it, so its license and its notices stay. If there is none, or it does not allow this, say so before you go on.
3. **Read one whole screen,** with everything it uses, down to where its data comes from. Run it when you can, and keep a picture of it at a narrow and a wide window. Write down every state that it can be in: loading, empty, failed, long texts, dialogs, after scrolling, and with the pointer on something.
4. **Make two lists.** What has a counterpart, from [references/guide.md](references/guide.md). And what has none. Tell the person the second list before you write code, with what you propose for each. Do not leave something out silently, and do not write a poor copy of a large library without asking.
5. **Convert from the inside out.** First types and rules without a screen, then the data, then the state, and the look last. The first parts are mostly plain TypeScript.
6. **Convert what it does, not line by line.** Code that only works around the old framework is not needed here. Texts, order, and behavior stay as they are. Do not improve the design on the way.
7. **One screen at a time.** After each one run `npm run typecheck` and `npm run build`, and repair the hints of the build too. Do not begin the next one before this one works.
8. **Compare in a browser.** Open the old and the new screen next to each other, at the same widths, and go through every state from step 3. Use it with the keyboard once. Do not trust your eyes: compare the texts of both, the place and size of elements with `getBoundingClientRect()`, or two pictures pixel by pixel. The type check and the build find none of this.
9. **Say at the end** what was converted, what is different and why, what is missing, and what you could not check.

## What to decide with the person

- **Whether to convert at all.** A site that is only read gets heavier and nothing better: a blog post of a small theme went from 6 KB of JavaScript to 35 KB, compressed. The end of [references/guide.md](references/guide.md) says when Astro is the better choice. Say this first.
- **The content.** Markdown files can stay as they are, and are read while building. Say which plugins, shortcodes, and components they use, because each of these needs work of its own.
- **Addresses.** They have to stay, or old links break. List them from the old build, and compare the list with the new one at the end.

## What bites

| In Astro | Here |
|---|---|
| Code between the two `---` | Goes into `load()`. In the body of the page it would run in the browser as well, and bring its imports along |
| A `Date` from the frontmatter | A text. `load()` has to give what survives JSON |
| `[...slug].astro` | One file per depth. A page that is missing is only a warning in the build, so compare the addresses |
| Straight quotes, `--`, and `...` in Markdown | Astro turns them into “curly ones”, dashes, and an ellipsis. A parser does not, unless you do the same |
| `<script>` with `document.querySelector()` | A state in the composable |
| `<script>` with `document.createElement()` | Parts of the page that are in no template: copy buttons, links at headings, a bar at the top. Read every script to its end |
| A page that is only text | It has JavaScript here. Do not promise the scores of the old site |
| Global CSS for the content of Markdown, `prose` of Tailwind | A `Modifier` for each kind of block, in the one composable that shows them. Read the calculated values off the old page. What `prose` says about neighbours, such as no space above what follows a heading, becomes a condition, and its quotes around a `blockquote` come from CSS |
| `<slot />` of a layout per page | One `layout` for all pages. What only some pages have is a composable that they call |

## What stays in Astro

One site can be made by both: Astro builds the pages that are read, and an app with this framework is built into a folder next to it, such as `/app/`, with the `base` option of Vite. That is often the better answer for a blog with one interactive part.
