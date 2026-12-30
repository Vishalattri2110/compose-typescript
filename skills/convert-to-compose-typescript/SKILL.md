---
name: convert-to-compose-typescript
description: How to convert a page or an app to compose-typescript when no other skill knows where it comes from, such as Angular, Solid, Qwik, Lit, Ember, jQuery, Alpine, a template of a server, or plain HTML, CSS, and JavaScript. Use this skill when somebody wants to port, rewrite, migrate, or move such a page to compose-typescript, or to rebuild a page from its address or a picture.
license: Apache-2.0
---

# Convert to compose-typescript

For everything without a skill of its own. If the source is React, Vue, Svelte, Astro, or Jetpack Compose, stop here and read `convert-from-react`, `convert-from-vue`, `convert-from-svelte`, `convert-from-astro`, or `convert-from-jetpack-compose` next to this one.

This skill does not know the source. It has no table of its names, so it works from what the page does and how it looks. Tell the person that before you begin: more depends on running the old page and on comparing, and what only an expert of the old framework would see may be missed.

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

## Read a page without knowing its framework

1. **Take the page and not the code as the truth.** Open it and look at the finished HTML, the calculated styles, and the requests. The code says why, the page says what.
2. **Find the state.** Everything that changes while the page is open is one: a class that comes and goes, a text that is rewritten, `data-*` attributes, the address, a value in `localStorage`. Write a list with a name and a type for each. This list becomes the states here, and all code that writes to the page disappears.
3. **Find what calls what.** From each event to the state that it changes. Things that run by themselves are the easy ones to miss: timers, listeners on `window`, code that runs once at the start.
4. **Separate the rules from the page.** Whatever calculates and never touches an element can stay almost as it is. Move it first, with its tests.
5. **Let chance stand still.** To compare a page that uses `Math.random()` or the time, replace them in both with the same row of values, and start both at the same point.
6. **Look up what you do not know** in the documentation of the old framework, for the version in its `package.json`. Do not guess what a word of its templates means.

## What to decide with the person

- **Whether to convert at all.** For a page with little that moves, plain HTML may be the better answer.
- **The look.** Build it with a theme of `defineTheme()` and the `Basic` components, or move to one of our design systems, which changes it. Bootstrap, Angular Material, and others have no copy here.
- **What nobody uses any more.** Old pages have parts that no one opens. Ask, and do not leave them out on your own.

## What bites

| In the source | Here |
|---|---|
| Code that changes elements | It fights with the framework, which owns the page. Change a state |
| The state is in the page, such as a class or an attribute | Give it a name: `const isOpen = remember(() => mutableStateOf(false))` |
| An object that is changed in place | Nobody notices. Set a new one, or use `mutableStateListOf()` |
| Two-way binding, observables, signals | A state with `.value`. For a stream `collectAsState()` |
| Services and injection | Objects made at the top of a file, or `compositionLocalOf()` |
| `$(document).ready()` and code at the start | Most of it is gone. The rest is `DisposableEffect(true, () => { ... })` |
| A plugin that takes an element | A component of ours if there is one. Otherwise `rememberElementRef()` with `DisposableEffect()`, and ask before a large library comes along |
| HTML that is put together from texts | Calls, one after the other. A text of a visitor is always `Text()` |
| A click on a `<div>`, or on an `<a>` without `href` | `BasicButton`. The keyboard then reaches it, which it did not before |
| Values in `localStorage` | People have them already. `storedStateOf("game", null, { oldKey: "gameState" })` takes them over, when the shape stays the same |
| `max-width` in media queries | Turned around: the narrow look first, then `Modifier.md()` for wider |

## What stays as it is

Files in `public/`, addresses, texts, and an API on a server do not have to change. A library without a framework, such as one for maps or editors, can stay and be mounted into an element. When the server makes the pages with its own templates, the two can live next to each other: give one address after the other to the new app.
