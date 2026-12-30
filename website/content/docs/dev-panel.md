---
title: Developer panel
description: See what goes wrong on a page, which composable drew something, what it remembers, and why it runs, on the page itself.
---
The dev server puts a round button in a corner of every page. It tells you when something is wrong, and leads to the panel with the details. **Alt+Shift+C** (**⌥⇧C** on a Mac) opens the panel directly. Nothing of it is in your build.

## The button

| What you see | What it means |
|---|---|
| A red number | That many errors happened on this page |
| An orange edge with a dot | Something runs for nothing, or starts itself again and again |
| A turning ring | The page is being compiled, or takes over your last edit |

Press it for a small menu:

- **Findings**, one line each. Click one to open its place in your editor
- **Route**: which page this is, how it is [rendered](/docs/rendering), and what decided that
- **Runs**: how often the composables on the page ran, and how often they were skipped
- **Open the panel**
- **Move to the next corner**. You can also drag the button. It stays where you put it
- **Hide until the next start** of the dev server. An error still shows the button

An edit clears the findings. What is still wrong shows up again.

### Runs for nothing

A composable is [skipped](/docs/composables#running-again) when its arguments are the same. When a call ran again ten times only because an argument was another object with the same content, it becomes a finding: "Card ran 12 times for nothing: tags is another object with the same content." Keep the object with `remember()`, or make it outside of the composable.

### Loops

A composable that changes what it reads would run without end:

```ts
const CartPage = () => {
  const total = remember(() => mutableStateOf(0));
  Text(`Total ${total.value}`);
  total.value = total.value + 1; // wrong: every run causes the next one
};
```

After 100 runs in a row this stops with an error. In the dev server, the error says how it came about, also when several composables or effects are part of it: "CartPage writes `total` in line 4, and reads it in line 3 of src/pages/cart.ts."

Some loops are slower. An effect that changes its own key a frame later starts again with every frame. The page works, but the computer never rests. After two seconds this becomes a finding with the same kind of sentence. It is not stopped. Animations and clocks that start only once are not reported.

When a loop leaves the browser no time at all, the page freezes and the button cannot change. The sentence is then in the console of the browser, without lines.

## The panel

| Tab | Answers |
|---|---|
| Composables | What is this, where is it in the code, and what does it hold? |
| Runs | What runs again, and why? |
| Log | What did `Log` write, and what failed? |
| Page | Which route is this, with which data, and how does it look for others? |

## What is this?

Press the button with the arrow, then click something on the page. The page does not notice the click. The panel shows

- where the composable is called and where it is written. Click a place to open it in your editor
- the composables around it
- its arguments, by name
- its state: everything it keeps with `remember`, `rememberSaveable`, or a ViewModel, by the name of the variable
- its effects with their keys, and the CompositionLocals at this place

This also works for a dialog that is open. With the keyboard, the arrow keys go to the composables around an element, Enter takes one, and Escape stops.

## Change a state

Texts, numbers, and switches of a state can be changed in the panel, also deep inside: a field of an object in a state, an entry of a state list, or a state in a ViewModel. Press Enter, and the page follows. What is not in a state is only shown, because nothing would run again.

## The tree

It starts with the composables that you wrote. "And what they call" adds `Column`, `Text`, and other components at the places where you use them, "Everything" what is inside of those. The filter looks at names, keys, and the first text among the arguments.

Next to each name is how often this composable ran and how often it was skipped since it came onto the page. Counting starts with the page, so nothing is missing when you open the panel later. "1 run, 0 skips" means that it was drawn once and has been left alone since.

## Why does it run?

While the panel is open, composables that run again get a frame on the page, and the Runs tab lists them with their reasons. Reasons from before you opened it are not known. Open one to see:

- **State total of CartPage changed**, with the line that changed it
- **Argument post changed**
- **Argument options is another object with the same content.** This run was for nothing. Keep the object with `remember()`, or make it outside of the composable
- a static CompositionLocal around it changed, its code changed, or it was asked to

More than ten runs in a second are marked. "ms" is the time a composable took without other composables in it. Safari only measures whole milliseconds, so look at the sum of many runs there.

State that you read inside of `Column(() => { ... })` runs the Column again, and not the composable around it. The list then shows "Column in CartPage".

Press Clear, do one thing on the page, and look at what is in the list.

## Log

The last lines of [`Log`](/docs/logging) and the last errors, also from before the panel was open, with the line they come from. Filter by level, tag, or text.

## Try the page out

The Page tab has switches for light and dark, text at 150% and 200%, right to left, and the density when the page uses Compose UI. Light and dark is the setting of your app, so it stays. The others end when you close the tab of the browser. Text size changes `rem`, but not the widths of [breakpoints](/docs/styling), which follow the setting of the browser.

A page cannot turn on reduced motion for its own styles. Use the settings of your system, or in Chrome the Rendering tab of the developer tools.

A design system of your own can offer choices too:

```ts
if (import.meta.env.DEV) {
  offerThemeChoice(shopTheme, "density", { compact: { space: { s: 4, m: 8 } }, roomy: { space: { s: 12, m: 24 } } });
}
```

## Place and keys

Move the panel to the right, the bottom, or the left with the button at the top, and drag its edge to resize it. On a narrow screen it is always at the bottom.

Alt+Shift+C opens the panel, leads from the page into it, and closes it from there. Escape closes it as well. The focus then goes back to where it was.

The button is the last stop of the Tab key on every page. Enter opens its menu, and Escape closes it.

## Tests and turning it off

The page cannot find the panel with its own queries, and neither can Playwright. In a browser that is driven by a test there is no button either, so nothing is in the way of a click. The keys still work.

Turn all of it off, with the button, the counting, and the search for loops:

```ts vite.config.ts
import composeTs from "compose-typescript/vite";
import { defineConfig } from "vite";

export default defineConfig({ plugins: [composeTs({ devPanel: false })] });
```
