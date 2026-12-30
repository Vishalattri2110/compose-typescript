---
name: convert-from-jetpack-compose
description: How to convert screens of an Android app in Kotlin and Jetpack Compose, or of Compose Multiplatform, to a website with compose-typescript. Use this skill when somebody wants to port, rewrite, translate, or move Kotlin composables, ViewModels, navigation, or a Material 3 theme to compose-typescript or to the web, also when they only paste a composable and ask for "the same in TypeScript".
license: Apache-2.0
---

# Convert from Jetpack Compose

Compose TypeScript has the names of Jetpack Compose, so much of a screen can be read across. That is also the danger: code that looks right in Kotlin runs differently in a browser. The names are the easy part. Take your time for state, layout, and what belongs to Android.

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

- **The look.** Compose UI has the component names of Material 3 and a look of its own. Compose Material looks like Material Design and has the names that it has on the web. Neither is a copy of Material 3 on Android. Ask when the project does not use one yet.
- **Pages or an app.** Content that everybody sees the same becomes pages that are exported to HTML. An app behind a sign-in uses `rendering: "browser"` in `createApp()`.
- **Wide windows.** A phone screen that is only stretched looks empty on a computer. The source rarely says what should happen there.

## What bites

| In Kotlin | Here |
|---|---|
| `var x by remember { mutableStateOf(0) }` | `const x = remember(() => mutableStateOf(0))`, and `x.value` everywhere |
| `StateFlow` and `collectAsStateWithLifecycle()` | A state in the ViewModel, which the screen reads with `.value`. Keep a flow only where values come over time |
| `data class` and `copy()` | An interface with `readonly` fields, and `{ ...old, name }`. Two objects with the same content are not equal, so give lists a `key` and compare by id |
| `sealed interface UiState` with `when` | A union with a `kind`, and `switch` |
| `Modifier.padding(8.dp).background(red).padding(8.dp)` | The order means nothing here, and the second padding wins. For two layers wrap in a `Box` |
| `Modifier.padding(16.dp).size(100.dp)` | The padding is inside of the 100. For room around it use `Modifier.margin()` or a parent with padding |
| `Modifier.clickable {}` on a `Row` | `Link` for what leads to a page, and `Button` or a clickable `Card` for what does something. A keyboard has to reach it. A row with buttons in it cannot be a `Link`: make its title the link |
| A `Row` with `horizontalScroll()` inside of a `Box` | A `Box` grows with its content, so nothing scrolls and the page gets too wide. Leave the `Box` out, or give its child `Modifier.widthIn({ min: 0 })` |
| `Modifier.widthIn()` or a vertical `padding()` on a `Text` in a sentence, a `Box`, or `Crossfade` | A `Text` alone is a part of a line, so it has no width of its own. Put the modifier on a `Box` around it, or say `as: "p"` |
| `Modifier.fillMaxSize()` and `weight(1f)` in a `Column` | A page grows with its content and scrolls. Give a height only where the original really fills the window |
| `LazyColumn` for ten rows | A `Column` with `key()`. Lazy lists are for long ones, and for `animateItem()`, which works nowhere else |
| `Scaffold` passes `innerPadding` | It passes nothing. Leave the padding out |
| `LaunchedEffect(Unit)` that loads data | `load()` of the page when the data is the same for everybody, or the ViewModel |
| `viewModelScope.launch { }` | `this.viewModelScope.launch(async (signal) => { })`. Check `signal.aborted` after every `await` |
| `Dispatchers.IO` | Nothing. Requests never block the page. Long calculations do, and belong into a worker |
| DataStore, `SharedPreferences` | `storedStateOf()` from `compose-typescript/storage`. It is a state, not a flow |
| `stringResource(R.string.x)`, plurals, and `values-in/strings.xml` | `createStringResources()`, one file per language. Values are `%s`, `%d`, or with a place `%1$s`. Other forms, such as `%1s`, stay in the text as they are |
| Icons of `Icons.Default` | `Icon` takes the path as text, but draws lines. Icons of Material are filled: `Icon(PATH, { viewBox: "0 0 960 960", modifier: Modifier.css({ fill: "currentColor", stroke: "none" }) })`, or `SvgIcon` in Compose Material. Look at the license of the icons |

## What stays in Kotlin

Sensors, background services, widgets, broadcast receivers, `AndroidView`, and code in C have no counterpart. Camera, position, notifications, files, and sharing exist, with the rules of browsers: they need HTTPS, a permission, and often a press of the person first. Look into `references/api/device.md` and `references/api/permissions.md` of the first skill.

A shared module of Kotlin Multiplatform can stay in Kotlin and be compiled to JavaScript. Propose that when the rules in it are large, instead of writing them again.
