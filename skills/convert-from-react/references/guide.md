# Coming from React

From https://ahmadnathanfirdaus.github.io/compose-typescript/docs/react. Written by scripts/make-convert-guides.mjs, so change the page and not this file.

## One screen in both frameworks

Both versions start at zero and add one each time you press the button. Use the React example as an app component. For Compose TypeScript, use a project with Compose UI from [Getting started](https://ahmadnathanfirdaus.github.io/compose-typescript/docs/getting-started) and replace `src/pages/index.ts`.

```text App.tsx
import { useState } from "react";

export default function Counter() {
  const [count, setCount] = useState(0);

  return (
    <div>
      <p>Count: {count}</p>
      <button type="button" onClick={() => setCount((value) => value + 1)}>
        Add one
      </button>
    </div>
  );
}
```

```ts src/pages/index.ts
import { Column, mutableStateOf, remember } from "compose-typescript";
import { Button, Text } from "compose-typescript/ui";

const Counter = () => {
  const count = remember(() => mutableStateOf(0));

  Column(() => {
    Text(`Count: ${count.value}`, { as: "p" });
    Button({ onClick: () => count.value++ }, () => Text("Add one"));
  });
};
export default Counter;
```

`remember` keeps the state object across recompositions. A composable that reads `count.value` tracks that read. The click handler writes to the same `.value`, which schedules recomposition. Composables describe the page by calling other composables.

The Vite plugin finds composable calls by name. Use a capital letter for a composable such as `Counter`. A composable that returns a value normally starts with `remember` or ends in `AsState`. Call it by its name so the plugin can give the call a key. See [Composables](https://ahmadnathanfirdaus.github.io/compose-typescript/docs/composables#how-it-finds-composables).

## Where familiar ideas fit

| In React | In Compose TypeScript |
|---|---|
| `useState` | `remember(() => mutableStateOf(initial))`. Read and write `.value`. |
| `useMemo` | `remember(key, () => calculate())` caches until the key changes. `derivedStateOf()` follows other state reads. |
| `useCallback` | Not needed. The plugin keeps a function the same while the values it uses are the same. See [What the compiler does](https://ahmadnathanfirdaus.github.io/compose-typescript/docs/composables#what-the-compiler-does). |
| `useRef` for an element | `rememberElementRef()`, passed to `Modifier.ref()`. Read `.current` in an effect or an event handler. |
| `useRef` for a value | `remember(() => ({ current: 0 }))`. A plain object is not followed, so a change runs nothing again. |
| `useEffect` | `DisposableEffect(key, ...)` starts work that has cleanup. `LaunchedEffect(key, ...)` runs async work and provides an `AbortSignal`. |
| Context | `compositionLocalOf()` creates a value, `CompositionLocalProvider()` supplies it, and `.current` reads it. |
| `children` | A `() => void` content callback, often the last argument. Call it where its output belongs. |
| A list item's `key` prop | Wrap the item's call in `key(item.id, () => Item(item))` so remembered state follows that item. |
| `<Suspense>` | Async data uses `load()` or explicit loading state. For a code-split composable, `lazyComposable()` accepts a `placeholder`. |
| An error boundary | Use `ErrorBoundary({ fallback }, content)`. Its fallback gets the error and a retry function. [Errors](https://ahmadnathanfirdaus.github.io/compose-typescript/docs/errors) explains which failures it catches. |
| `createPortal` | There is no general portal API. For an overlay, start with components such as `Dialog` or `DropdownMenu`, or render the content from an app-level overlay host. |

Read [State and effects](https://ahmadnathanfirdaus.github.io/compose-typescript/docs/state), [Pages and data](https://ahmadnathanfirdaus.github.io/compose-typescript/docs/pages), and [Rendering and code size](https://ahmadnathanfirdaus.github.io/compose-typescript/docs/rendering#heavy-parts) for the lifecycle and loading details.

## Styles and pages

| In React projects | In Compose TypeScript |
|---|---|
| `className` with CSS or Tailwind | A chain of `Modifier`, such as `Modifier.padding(16).background(Colors.surface)`. It becomes CSS classes. The order does not matter, except that the last one wins when two set the same. |
| `hover:` and `md:` in Tailwind | `Modifier.hover((m) => m.background("gold"))` and `Modifier.md((m) => m.padding(32))`. |
| A file in `app` or `pages` of Next.js | A file in `src/pages`. `[slug].ts` takes part of the address, and `staticPaths()` lists the pages to export. |
| Data in a Server Component or `getServerSideProps` | `load()` in the file of the page. It runs in the build, or for every request with `rendering = "server"`. It never runs in the browser. |
| `layout.tsx` | `layout` in `createApp()`, one for all pages. |

There are no Server Components. The code of a composable is part of the download, unless the page is in a file of its own. See [Pages and data](https://ahmadnathanfirdaus.github.io/compose-typescript/docs/pages) and [Styling](https://ahmadnathanfirdaus.github.io/compose-typescript/docs/styling).

## One screen at a time

A React app does not have to move in one go. A composable can be a component in it, and a React component can be a part of a composable. [Inside other sites](https://ahmadnathanfirdaus.github.io/compose-typescript/docs/embed#moving-a-react-app-over-piece-by-piece) has both, and an order that works.

## When to stick with React

Keep React when an existing app depends on React components, framework conventions, or tools your team already knows. React is also a better fit when a library you need ships only a React integration. Compose TypeScript is an option for a new DOM-based app when your team wants the Compose style of state, layout, and content callbacks.
