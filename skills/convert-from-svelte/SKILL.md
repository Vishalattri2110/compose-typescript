---
name: convert-from-svelte
description: How to convert components, pages, or a whole app from Svelte 4 or 5, also with SvelteKit, to compose-typescript. Use this skill when somebody wants to port, rewrite, migrate, or move .svelte files, runes, stores, load functions, or form actions to compose-typescript, also when they only paste a component and ask for "the same" in it.
license: Apache-2.0
---

# Convert from Svelte

A Svelte component is a script that runs once and markup that follows its variables. A composable is one function that runs again as a whole when something changes that it reads. The compiler of Svelte turns plain variables into state; here state is an object that you can see, with a `.value`.

Look first which Svelte it is. `$state` and `$props` are Svelte 5. `export let`, `$:`, and `on:click` are the older syntax, which still runs in version 5, and one project may have both.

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

- **Whether to convert at all.** The end of [references/guide.md](references/guide.md) says when Svelte is the better choice. The download gets larger, because Svelte leaves almost nothing of itself in it.
- **The look.** Styles in a component become a `Modifier` next to it, colors and distances a theme with `defineTheme()`.
- **Where a page is made.** SvelteKit renders every page on a server unless told otherwise. Here a page is exported, and `rendering = "server"` has to be said.

## What bites

| In Svelte | Here |
|---|---|
| `let count = $state(0)` in the script | Without `remember`, it starts at 0 again on every update: `remember(() => mutableStateOf(0))` |
| `todos[2].done = true` | Changes the object and not the page. `todos[2] = { ...todos[2], done: true }` in a `mutableStateListOf()` |
| `$effect` and `$:` find what they read | Effects here only know their keys. Name everything that should start them again |
| `$derived` around everything | Leave it out. A `const` is calculated anew whenever it matters |
| `{#if isOpen}` | `if (isOpen.value)`. Without `.value` it is always true, because a state is an object |
| `$effect` with `async` work | The function gets an object: `LaunchedEffect(id, async ({ signal }) => { ... })` |
| `transition:` on an element in an `{#if}` | The condition moves into `AnimatedVisibility(isOpen, content)`. With an `if` around it, the end is never seen |
| `+page.ts` that fetches when somebody follows a link | `load()` runs while building, or on the server. Data of the moment needs `rendering = "server"` or a `ViewModel` |
| `cookies`, `locals`, `actions` | Only on a page with `rendering = "server"` |
| A page that works without JavaScript | It still can: a `Form` with `rememberPageForm()` sends itself. Buttons in it need `type: "submit"`, and the action has to do what the script does otherwise. Try it with JavaScript switched off |
| `<svelte:window onkeydown>` that clicks a button | Call the function that the button calls, with the same condition as in the source. A button that was just switched off may still have the focus |
| A store at the top of a file | On a page with `rendering = "server"`, all visitors share it |

## What stays in Svelte

A Svelte component does not run inside of a composable by itself. When one part cannot be converted, mount it with `mount()` and `unmount()` of Svelte into an element: `Element("div", { ref })` with `rememberElementRef()`, started and ended in a `DisposableEffect`. Ask first, because the project then needs both compilers.
