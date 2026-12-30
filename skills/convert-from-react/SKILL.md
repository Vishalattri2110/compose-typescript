---
name: convert-from-react
description: How to convert components, pages, or a whole app from React, also with Next.js, Tailwind, Redux, or a component library, to compose-typescript. Use this skill when somebody wants to port, rewrite, migrate, or move React or JSX code to compose-typescript, also when they only paste a component and ask for "the same" in it.
license: Apache-2.0
---

# Convert from React

Both describe a page with functions, but they run differently. A React component runs again as a whole and gives back elements. A composable gives back nothing: it calls other composables, and only what reads a changed state runs again. Most hooks that keep a function or a value from changing are not needed.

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

- **Whether to convert at all.** The page [guide](references/guide.md) says when React is the better choice. If the app lives from a React library without a counterpart, say so first.
- **The look.** Compose Material has the names and variants of Material UI. Compose UI has a look of its own. For an app with its own design system, build its theme with `defineTheme()` and its components from the `Basic` ones, which have no look.
- **Where a page is made.** Next.js decides per route. Here every page is exported, made for each request, or made in the browser, with `rendering`.

## What bites

| In React | Here |
|---|---|
| `return <div>...</div>` | Calls, one after the other. A `return` of a composable is ignored |
| `{isOpen && <Panel />}` | `if (isOpen) Panel()` |
| `items.map((item) => <Row key={item.id} />)` | `for (const item of items) key(item.id, () => Row(item))` |
| `useState` and `setCount(count + 1)` | `count.value++`. The new value is there on the next line |
| `useReducer`, Redux, Zustand | A `ViewModel` with states for a page, or a plain object with `mutableStateOf` at the top of a file for the whole app |
| `localStorage` in an effect, or a hook such as `useLocalStorage` | `storedStateOf()` from `compose-typescript/storage`, at the top of a file |
| `useMemo` and `useCallback` | Leave out `useCallback`. Keep `useMemo` as `remember(key, () => ...)` only for real work |
| `useEffect` that loads data | `load()` of the page, or a ViewModel. Not an effect |
| `useEffect` that sets a state from props | No effect: calculate it while composing |
| `useEffect(() => {}, [])` | `DisposableEffect(true, () => { ... })` for listeners, `LaunchedEffect(true, async ({ signal }) => { ... })` for async work |
| A dependency array | The keys come first, and only say when to start again. What an effect reads later is as fresh as `rememberUpdatedState()` makes it |
| `onChange={(e) => set(e.target.value)}` | `onValueChange: (text) => { name.value = text; }`. Fields give the value, not the event |
| A form with uncontrolled fields or React Hook Form | `rememberFormState()` with rules, or a schema of Zod |
| `onKeyDown` with Enter in a field | `onSubmit` of `TextField` |
| `onDoubleClick` | `Modifier.on("dblclick", ...)`, or `combinedClickable()` when a single click does something too. Give the same to people with a keyboard |
| A text with a link or a bold word in it | `RichText({ as: "p" }, () => { Text("Part of "); Link(...) })`. A `Row` would make boxes of them |
| React Router | A file in `src/pages` for every address, and `layout` in `createApp()` for what stays. The part after `#` is no page here, so ask whether old addresses with it are still used |
| React Query, SWR | The cache of `compose-typescript/network`, and `Pager` for pages of a list |
| `className="flex gap-4 p-4 md:p-8"` | `Row` or `Column` with `Arrangement.spacedBy(16)`, `Modifier.padding(16).md((m) => m.padding(32))` |
| `<div>` around everything | `Column`, `Row`, or `Box`. For a certain tag `Element("section", ...)`, or `as` of a component |
| CSS that reaches into children | A `Modifier` on the child. Selectors for the whole page go into `globalStyles` |
| `dangerouslySetInnerHTML` | Ask where the HTML comes from. There is no such option, and text of visitors must never become HTML |

Tailwind counts in steps of 4 px: `p-4` is 16. Colors such as `gray-500` become names in the theme and not numbers in the code.

## What stays in React

A React component cannot run inside of a composable by itself. When one part cannot be converted, such as an editor for rich text, mount it with its own React into an element: `Element("div", { ref })` with `rememberElementRef()`, and start and end it in a `DisposableEffect`. That brings React into the download, so ask first.
