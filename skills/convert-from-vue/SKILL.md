---
name: convert-from-vue
description: How to convert components, pages, or a whole app from Vue, also with Pinia, Vue Router, VueUse, or Nuxt, to compose-typescript. Use this skill when somebody wants to port, rewrite, migrate, or move single-file components, composables, stores, or Nuxt pages to compose-typescript, also when they only paste a .vue file and ask for "the same" in it.
license: Apache-2.0
---

# Convert from Vue

State looks alike in both: something with a `.value` that is followed wherever it is read. The danger is what stands around it. `setup` runs once and a template follows; a composable is one function that runs again as a whole. And Vue follows the inside of objects, which nothing does here.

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

- **Whether to convert at all.** The end of [references/guide.md](references/guide.md) says when Vue is the better choice.
- **The look.** Scoped styles become a `Modifier` next to the component, colors and distances a theme with `defineTheme()`. For an app on Vuetify, Quasar, or PrimeVue, ask which of our two design systems should take its place: none of them looks the same.
- **Where a page is made.** Nuxt renders on a server unless told otherwise, and a plain Vue app in the browser. Here it is `rendering`, and without it every page is exported.

## What bites

| In Vue | Here |
|---|---|
| `const count = ref(0)` in `setup` | Without `remember`, it starts at 0 again on every update: `remember(() => mutableStateOf(0))` |
| `form.name = "Ana"` on a `reactive` or a `ref` | Changes the object and not the page. `form.value = { ...form.value, name: "Ana" }` |
| `items.value[2].done = true` | The same: `items[2] = { ...items[2], done: true }` in a `mutableStateListOf()` |
| `watch(source, callback)` | `LaunchedEffect(source, ...)` also runs when the page appears, and `watch` does not. If it saves or sends something, do that in the handler |
| `async` work in a `watch` | The function gets an object: `LaunchedEffect(id, async ({ signal }) => { ... })`. In `viewModelScope.launch()` it is the `signal` itself |
| `watchEffect()` finds what it reads | Effects here only know their keys. Name everything that should start them again |
| A `ref` that is unwrapped in the template | `if (isOpen)` is always true, because a state is an object. It has to be `isOpen.value` |
| `v-model.trim`, `v-model.number` | Trimming the text while somebody types takes away the space before the next word. Clean it when it is used |
| `<form>` with `required` and `type="email"` | `Form` switches the checks of the browser off. Without `Rules`, a wrong address is sent |
| `<Suspense>` first, `v-if="loading"` later | Two ways to look while loading. Look at both in the old page, and make them on purpose |
| `v-if` with `v-else` on two fields of the same kind | Each has its own state. Nothing is reused, so a `key` against that is not needed |
| Several routes with one component | A file for each, which calls the same composable. Vue keeps the component between them, here everything in it starts over and is loaded again, also from `/tag/a` to `/tag/b`. What should stay goes to the top of a file, or into the layout |
| A global store | On a page with `rendering = "server"`, all visitors share it. Use `load()` for what belongs to one |
| Imports that Nuxt adds by itself | Write every import |

## What stays in Vue

A Vue component does not run inside of a composable by itself. When one part cannot be converted, such as a large editor, mount it with `createApp()` of Vue into an element: `Element("div", { ref })` with `rememberElementRef()`, started and ended in a `DisposableEffect`. That brings Vue into the download, so ask first.
