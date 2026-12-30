# Coming from Svelte

For Svelte 5 with runes, the older syntax of Svelte 4, and SvelteKit 2 and 3. What HTML and CSS become is in [html-and-css.md](html-and-css.md).

## One component in both

```svelte Volume.svelte
<script lang="ts">
  import { fade } from "svelte/transition";
  import type { Snippet } from "svelte";

  let { value = $bindable(5), max = 10, warning }: { value?: number; max?: number; warning?: Snippet<[number]> } = $props();
  const percent = $derived(Math.round((value / max) * 100));
  $effect(() => { document.title = `Volume ${percent}%`; });
</script>

<div class="volume">
  <button onclick={() => value--} disabled={value === 0}>Quieter</button>
  <strong>{percent}%</strong>
  <button onclick={() => value++} disabled={value === max}>Louder</button>
  {#if value > 8}<p transition:fade>{@render warning?.(value)}</p>{/if}
</div>

<style>
  .volume { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
</style>
```

```ts src/components/volume.ts
import { Alignment, AnimatedVisibility, Arrangement, BasicButton, BasicText, PageTitle, Row } from "compose-typescript";

export interface VolumeProps {
  value: number;
  onValueChange: (value: number) => void;
  max?: number;
  warning?: (value: number) => void;
}

export const Volume = (p: VolumeProps) => {
  const { value, max = 10 } = p;
  const percent = Math.round((value / max) * 100);
  PageTitle(`Volume ${percent}%`);

  Row({ wrap: true, verticalAlignment: Alignment.CenterVertically, horizontalArrangement: Arrangement.spacedBy(12) }, () => {
    BasicButton({ onClick: () => p.onValueChange(value - 1), enabled: value > 0 }, () => BasicText("Quieter"));
    BasicText(`${percent}%`, { as: "strong" });
    BasicButton({ onClick: () => p.onValueChange(value + 1), enabled: value < max }, () => BasicText("Louder"));
    AnimatedVisibility(value > 8, () => p.warning?.(value));
  });
};
```

The script of a Svelte component runs once, and its runes keep the rest up to date. A composable has no part that runs once: the whole function runs again when something changes that it reads. So what the script made once goes into `remember`, and everything that is calculated just stands there.

## State

| In Svelte | Here |
|---|---|
| `let count = $state(0)`, or `let count = 0` of Svelte 4 | `const count = remember(() => mutableStateOf(0))`, and `count.value` for reading and writing |
| `$state({ name: "" })` and `user.name = "Ana"` | An object is not followed inside: `user.value = { ...user.value, name: "Ana" }`. Or one state per field |
| `$state([])` and `push()` | `mutableStateListOf()`. The list is followed, its items are not: replace an item |
| `SvelteMap`, `SvelteSet` | `mutableStateMapOf()`, `mutableStateSetOf()` |
| `$state.raw()`, `$state.snapshot()` | `mutableStateOf()`. Its value is always the plain one |
| `$derived()`, `$derived.by()`, `$: double = count * 2` | A `const`. `remember(() => derivedStateOf(() => ...))` when it is expensive |
| A `$derived` that is written to for a while | `remember(source, () => mutableStateOf(source))`: it starts over when the source changes |
| `$effect(() => { ... })`, `$: { ... }` | `DisposableEffect(id, () => { ...; return () => { ... }; })` or `LaunchedEffect(id, async ({ signal }) => { ... })`. What it reads has to be named as a key |
| An effect that sets another state | No effect: calculate it, or write both in the handler |
| `$effect.pre()`, `beforeUpdate`, `afterUpdate` | `SideEffect()` after every update. There is nothing before it |
| `onMount()`, `onDestroy()` | `DisposableEffect(true, () => { ...; return () => { ... }; })` |
| `tick()` | `flushSync()` in a handler. In an effect the page is up to date |
| State in a `.svelte.ts` file | `mutableStateOf()` at the top of a file, or a function `rememberCounter()` |
| `writable()`, `readable()`, `$store` | `mutableStateOf()` at the top of a file, and `.value`. For one of a library `collectAsState()` |
| `derived()` of a store | `derivedStateOf()` |
| `setContext()`, `getContext()`, `createContext()` | `compositionLocalOf()`, `CompositionLocalProvider()`, and `.current`, read while composing |
| `$inspect()` | `SideEffect(() => console.log(count.value))`, and take it out again |

## Markup

| In Svelte | Here |
|---|---|
| `{name}` | `Text(name)` |
| `{#if}`, `{:else}` | `if` and `else` |
| `{#each items as item (item.id)}` | `for (const item of items) key(item.id, () => ItemRow(item))` |
| `{:else}` of an `{#each}` | `if (items.length === 0)` |
| `{const area = width * height}`, `{@const}` | A `const` in the loop |
| `{#key id}` | `key(id, content)` |
| `{#await promise}` | `load()` of the page, or a `ViewModel` with `UiStateContent` |
| `{@render children()}`, `<slot />` | `content: () => void`, the last argument |
| `{#snippet row(item)}`, a named slot, `let:item` | `row: (item: Item) => void`, called as `p.row(item)` |
| `$props()`, `export let` | An interface, and `const { max = 10 } = p` |
| `$bindable()`, `bind:value` on a component | Two options: `value` and `onValueChange`. The state stays with the caller |
| `bind:value`, `bind:checked` on a field | `value: name.value, onValueChange: (text) => { name.value = text; }`, `checked` and `onCheckedChange` |
| `bind:group` | `RadioGroup`, or a list in a state for boxes |
| `bind:this` | `rememberElementRef()` with `Modifier.ref(field)` |
| `bind:clientWidth` | `Modifier.then(onSizeChanged(({ width }) => { ... }))` |
| `onclick={save}`, `on:click={save}` | `onClick: save` |
| `on:click\|preventDefault`, `event.preventDefault()` | `Modifier.on("click", (event) => event.preventDefault())` |
| `createEventDispatcher()` | A function per event: `onSelect: (id: number) => void` |
| `class={["card", { active }]}`, `class:active` | `card.then(isActive ? active : undefined)` |
| `style:width` | `Modifier.style({ width: "40%" })` |
| `use:tooltip`, `{@attach tooltip}` | A function that returns `Modifier.attach({ name, value, setup })`. An action of a library is a plain function too: `setup: (element) => confetti(element, options)?.destroy` |
| `transition:fade`, `in:`, `out:` | `AnimatedVisibility(isOpen, { enter, exit }, content)` |
| `animate:flip` | `AnimatedItems(items, { key }, content)` |
| `Spring`, `Tween`, `spring()`, `tweened()` | `animateFloatAsState(target)`, or `Animatable` when a handler moves it |
| `prefersReducedMotion` | Nothing for animations of the framework, they follow it. For your own `rememberMediaQuery("(prefers-reduced-motion: reduce)")` |
| `<svelte:window onkeydown>` | `DisposableEffect(true, () => { ... })` with `addEventListener` and its opposite |
| `<svelte:head>` | `meta` of the page |
| `<svelte:element this>`, `<svelte:component>` | `as` of a component, or a `switch` with a plain call in each case |
| `<svelte:boundary>` | `ErrorBoundary({ fallback }, content)` |
| `{@html}` | Nothing. See the end of [html-and-css.md](html-and-css.md) |
| `:global()` in a style | An option of the child: `modifier`, `colors`, or `parts` |

## SvelteKit

| In SvelteKit | Here |
|---|---|
| `src/routes/blog/[slug]/+page.svelte` | `src/pages/blog/[slug].ts` |
| `(group)` folders | Leave them out. They are not part of the address |
| `[...rest]`, `[[lang]]`, `[id=integer]` | Not there. One file per depth, such as `[folder]/[slug].ts`, that calls the same composable. Check the value in `load()` and call `notFound()` |
| `+page.server.ts` with `load` | `load()` in the file of the page. It gets `params`, and `cookies` and `request` with `rendering = "server"` |
| `+page.ts` with `load` | The same. It never runs in the browser here, so a request of the browser itself goes into a `ViewModel` |
| `+layout.server.ts` | `loadLayout` in `createApp()`, one for all pages. It knows no visitor |
| `parent()`, `locals` | A function that both call, or `requestValueOf()` from `compose-typescript/server` |
| `+layout.svelte` | One `layout` in `createApp()`. For a part of the pages, a composable that each of them calls |
| `error(404)`, `redirect(303, "/x")` | `notFound()`, `redirect("/x")` |
| `+error.svelte` | `src/pages/404.ts`, and `error` in `createApp()` |
| `actions` with `fail()` | `actions = { send: formAction(contact, handler) }`, which returns `{ errors }`. Only with `rendering = "server"` |
| `use:enhance`, `form` in the props | `rememberPageForm("send", contact)` |
| One form with several `formaction` | One `Form` per action, next to each other and not inside of each other. A button that sends a value is `Element("button", { attrs: { type: "submit", name: "key", value: "q" } })` |
| `result.type === "failure"` in `enhance` | `await form.submit()`, which gives `false` |
| `prerender = true`, `ssr = false` | `rendering = "export"`, `rendering = "browser"`. `"server"` has to be said, it is not the default |
| `csr = false` | Not there: every page brings its JavaScript |
| `entries()` | `staticPaths()` |
| `invalidate()`, `invalidateAll()`, `refreshAll()` | Nothing after an action, `load()` runs again. Otherwise a `ViewModel` |
| Remote functions `query`, `form`, `command` | An API route with `apiRoute()`, called through `createHttpClient()`. `form` is an action of the page |
| `+server.ts` | `src/api/...ts` with `apiRoute({ get: () => ... })` |
| `hooks.server.ts` | `middleware()` in `src/server.ts` |
| `$lib`, `#lib`, `$lib/server` | A relative path, and `src/server/` for what must stay on the server |
| `$env/...`, `$app/env/private` | `import.meta.env.VITE_...` for the browser, `process.env` in `src/server/` |
| `page` of `$app/state`, `$page` | `rememberRoute()`, `rememberQuery("tab")`, `rememberIsCurrentPath("/blog")` |
| `goto()`, `resolve()` | `LocalRouter.current`, read while composing, then `router.navigate("/blog")`. `Link` adds the base by itself |
| `beforeNavigate()` | `rememberNavigationBlocker(hasChanges)` |

## When to stick with Svelte

Keep Svelte when pages have to work without any JavaScript in the download, or when the app lives from a library that exists only for Svelte. Say so before you convert anything.
