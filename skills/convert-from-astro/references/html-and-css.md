# HTML, CSS, and what a page does

Written by scripts/make-convert-guides.mjs, so change references/guide.md of the skill convert-to-compose-typescript and not this file.

Every web project ends up as elements, styles, and listeners, wherever they were written. This is where they go. Names without an import are from `compose-typescript`.

## Elements

| In HTML | Here |
|---|---|
| `<div>` | `Column`, `Row`, `Box`, or `Grid`. Leave out a `div` that has no look and no layout. One whose children are only a flow of text or blocks is `Element("div", {}, content)` |
| `<main>`, `<nav>`, `<section>`, `<ul>`, `<li>` | The same four with `as: "main"`. Write the roles of lists as they were |
| `<h1>`, `<p>` | `Text("...", { as: "h1" })` of the design system, or `BasicText` without one |
| A sentence with `<a>`, `<strong>`, or `<code>` in it | `RichText({ as: "p" }, () => { Text("Read "); Link({ href }, () => Text("this")); })` of Compose UI, or `BasicRichText`. Write the spaces between the parts yourself, as in `"Read "` |
| `<a href>` | `Link({ href }, content)`, for other websites too. With the look of a button, the `LinkButton` of the design system |
| `<button>` | `Button`, or `BasicButton` for a look of your own: it begins without a border, a background, and padding, and its text is not centered. `Element("button")` keeps the border of the browser |
| `<input>`, `<textarea>`, `<select>` | `TextField`, `TextArea`, `Select`. Without a design system `BasicTextField`, `BasicTextArea`, `BasicSelect` |
| `<form>` | `Form({ onSubmit }, content)`, or `rememberFormState()` with rules. A page made per request can take its form itself, with `rememberPageForm()` |
| `required`, `type="email"`, `pattern`, `checkValidity()` | `Rules.required("...")`, `Rules.email("...")`. `Form` switches the checks of the browser off, so without rules everything is sent |
| `<input type="hidden">` | Nothing. A handler and a form know their values |
| `<img>` | `Image({ src, contentDescription })`. The text of `alt`, and `""` for a picture that only decorates |
| `<svg>` | `Icon(paths, { viewBox })`, which draws lines. For a filled one add `Modifier.css({ fill: "currentColor", stroke: "none" })`. A file: `Image` |
| `<table>` | `Table` or `BasicTable` |
| `<dialog>`, a modal, a drawer | `Dialog`, `ModalBottomSheet`, or `BasicDialog`. It is composed where its state is, and appears above everything |
| `<details>` | `ExpandableContent` with a button |
| Any other element | `Element("video", { attrs: { src }, on: { ended: onEnd } })` |
| `aria-label`, `role`, `data-*` | `Modifier.semantics("Close")`, `Modifier.attr("role", "status")` |
| `aria-expanded`, `aria-hidden`, and others that say true or false | `Modifier.semantics({ expanded: isOpen.value })`. `Modifier.attr()` writes `true` as an empty attribute, which means nothing there |
| An icon font, `<i class="icon-heart">` | An SVG as `Icon`. With the font, the letter from its CSS: `BasicText("\uf141")` with `aria-hidden` |
| Text for screen readers only (`sr-only`, `visually-hidden`) | `Text("...", { modifier: visuallyHidden })` |

## Layout

| In CSS | Here |
|---|---|
| `display: flex` | `Row`, and `Column` for `flex-direction: column` |
| `gap: 1rem` | `Arrangement.spacedBy(16)` |
| `justify-content` | `horizontalArrangement` of a `Row`, `verticalArrangement` of a `Column` |
| `align-items` | `verticalAlignment` of a `Row`, `horizontalAlignment` of a `Column` |
| `flex: 1`, `flex-wrap: wrap` | `Modifier.weight(1)`, `wrap: true` |
| `display: grid` | `Grid({ columns: { base: 1, md: 3 }, gap: 16 })`, or `Grid({ minColumnWidth: 220 })` for `auto-fill` |
| `max-width: 60rem; margin: 0 auto` | `Modifier.fillMaxWidth().widthIn({ max: 960 }).margin({ horizontal: "auto" })` |
| `position: absolute` | `Modifier.position("absolute", { top: 0, right: 0 })` in a `Box`, or `Modifier.align()` |
| A block that is as wide as its parent | Not by itself. A `Column` lets its children be as wide as their content: `horizontalAlignment: "stretch"`, and `Modifier.fillMaxWidth()` on the `Column` |
| Two margins that meet, 32 and 24 | The page shows the larger one, 32. In a `Column` both count, so write 32 once. An empty element with margins takes room here, too |
| Things in a line with a line break between them in the HTML | The break is a space of about 4 px. Here there is none: use `Arrangement.spacedBy(4)`, or a text with a space |
| `float: right` | A `Row` with `Arrangement.SpaceBetween`. What floats does not make its parent higher, a child of a `Row` does |

## Look

| In CSS | Here |
|---|---|
| A class, or a scoped style | A `Modifier` in a constant: `const card = Modifier.padding(16).borderRadius(8)` |
| A class that depends on a state | `card.then(isActive ? active : undefined)` |
| `:hover`, `:focus`, `:active`, `:disabled` | `Modifier.hover((m) => m.background("gold"))`, and the same for the others. Go on from the `m` that you get, also for a look in a constant: `m.then(active)`. Without it, that look counts all the time, and what was said before is lost |
| `@media (min-width: 768px)` | `Modifier.md((m) => m.padding(32))`. Other widths go into `breakpoints` of `createApp()`. Turn `max-width` around: the narrow look first |
| `@media (prefers-color-scheme: dark)`, `.dark` | Colors with `{ light, dark }` in the theme, or `Modifier.dark((m) => m.background("#111"))` |
| `:root { --brand: ... }` | `defineTheme({ colors: { brand: "..." } })`, then `theme.colors.brand` |
| `rem`, `em`, `clamp()`, `calc()` | A text instead of a number: `Modifier.padding("1.5rem")` |
| A property without a method | `Modifier.css({ "scroll-snap-type": "x" })` |
| A value that changes all the time | `Modifier.style({ width: "40%" })`, or `Modifier.graphicsLayer(() => ({ translationX: x.value }))` |
| `@keyframes`, `::before`, `:nth-child()` | `widgetCss("my-dot", ["@keyframes my-dot{...}", "[data-my-dot]{...}"])` at the top of the file, called while composing |
| `h2 + p`, `li:last-child`, `:has()` | A condition in the code: `look.then(isLast ? last : undefined)`. `widgetCss()` is weaker than every `Modifier`, so it cannot take back a margin |
| `content: "..."` in `::before` | Easy to miss: quotes, `#`, and labels that are in no HTML |
| Rules for plain tags, `::selection` | `globalStyles` of `createApp()` |
| `@font-face` | `defineTheme({ fonts: { text: { family, files } } })`, with files imported as `./inter.woff2?font` |
| Tailwind: `p-4 md:p-8 gap-2` | Steps of 4 px: `Modifier.padding(16).md((m) => m.padding(32))`, `Arrangement.spacedBy(8)` |

**The start is another one.** The framework takes away the margins of `h1`, `p`, and lists, the dots of lists, and the size and weight of headings. Everything has `box-sizing: border-box`, pictures are blocks and at most as wide as their parent, and fields and buttons have the font and the color of the page, where browsers write black. `<code>` is as large as the text around it, where browsers take 13 px. So read sizes and distances off the old page, not off its CSS.

## What a page does

| In a script | Here |
|---|---|
| A variable, and code that writes it into the page | `remember(() => mutableStateOf(0))`. Whoever reads `.value` follows it |
| `element.classList.toggle()`, `hidden = true` | A state, and an `if` while composing |
| `addEventListener("click")` | `onClick` of a `Button`. For other events `Modifier.on("dblclick", handler)` |
| A listener on `window` or `document` | `DisposableEffect(true, () => { ...; return () => { ... }; })`, which takes it away again |
| `setInterval()`, `setTimeout()` | The same effect, with `clearInterval()` in what it returns |
| `fetch()` when the page opens | `load()` of the page when the data is the same for everybody, or a `ViewModel` |
| `localStorage` | `storedStateOf()` from `compose-typescript/storage`. `oldKey` takes over what is there |
| `document.querySelector()` | A state. For a method of the element `rememberElementRef()` |
| `document.createElement()` | A composable. Read scripts to the end: what they add, such as copy buttons or a bar that shows how far one has read, is in no HTML file |
| A function of a library that takes an element | `Modifier.attach({ name, value, setup: (element) => start(element).stop })`. `setup` gives back what ends it |
| `matchMedia()`, a `resize` listener | `Modifier.md()` for a look, `rememberIsScreenFrom("md")` for another structure |
| `IntersectionObserver` | `OnVisible({ watch }, action)`, or `Modifier.revealOnScroll()` |
| A CSS transition on opening and closing | `AnimatedVisibility(isOpen, content)`, `ExpandableContent`, `Crossfade` |
| `location.href = "/x"` | `const router = LocalRouter.current` while composing, then `router.navigate("/x")` |
| `document.title` | `meta` of the page, or `PageTitle()` while it is open |
| `<link>` and `<meta>` for the whole site | They stay in `index.html` |
| `Math.random()`, `new Date()` when the page opens | An effect or a `ViewModel`, never while composing. An exported page has the state before that, such as an empty board |

## HTML and Markdown from elsewhere

There is no way to put a text into the page as HTML, on purpose: whoever writes that text could run a script. Turn it into a list of plain blocks in `load()`, and compose the blocks. A parser such as the lexer of `marked` and a highlighter may be as large as they like there: what only `load()` uses is not in the download.

1. Count first which kinds there are in all files: headings, tables, code with a title, notes such as `> [!TIP]`, and HTML in between. Each kind needs a composable, so this list is the size of the work. Show it to the person.
2. Let the function that makes the blocks throw an error for a kind that it does not know, with the text in it. The build then names the page. What is left out silently is found by a reader.
3. A page that is all plain HTML needs a parser of HTML, and a list of the elements that are allowed.
4. Keep the `id` of every heading, or links into the page break.
