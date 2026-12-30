# Coming from Vue

For Vue 3 with `<script setup>`, Pinia, Vue Router, and Nuxt 4. What HTML and CSS become is in [html-and-css.md](html-and-css.md).

## One component in both

```vue TagPicker.vue
<script setup lang="ts">
import { computed, ref } from "vue";

const props = defineProps<{ tags: string[]; title: string }>();
const picked = defineModel<string | null>({ required: true });
const query = ref("");
const shown = computed(() => props.tags.filter((tag) => tag.includes(query.value)));
</script>

<template>
  <section class="picker">
    <h2>{{ title }}</h2>
    <input v-model.trim="query" aria-label="Search tags" />
    <button v-for="tag in shown" :key="tag" :class="{ active: tag === picked }" @click="picked = tag">{{ tag }}</button>
    <p v-if="shown.length === 0"><slot name="empty">No tags.</slot></p>
  </section>
</template>

<style scoped>
.picker { display: grid; gap: 8px; }
.active { font-weight: 700; }
</style>
```

```ts src/components/tag-picker.ts
import { Column, Arrangement, BasicButton, BasicText, BasicTextField, Modifier, key, mutableStateOf, remember } from "compose-typescript";

export interface TagPickerProps {
  tags: readonly string[];
  title: string;
  picked: string | null;
  onPickedChange: (tag: string) => void;
  empty?: () => void;
}

const active = Modifier.css({ "font-weight": "700" });

export const TagPicker = (p: TagPickerProps) => {
  const query = remember(() => mutableStateOf(""));
  const wanted = query.value.trim();
  const shown = p.tags.filter((tag) => tag.includes(wanted));

  Column({ as: "section", verticalArrangement: Arrangement.spacedBy(8), horizontalAlignment: "stretch" }, () => {
    BasicText(p.title, { as: "h2" });
    BasicTextField({ label: "Search tags", value: query.value, onValueChange: (text) => { query.value = text; } });
    for (const tag of shown) {
      key(tag, () => BasicButton({ onClick: () => p.onPickedChange(tag), modifier: tag === p.picked ? active : undefined }, () => BasicText(tag)));
    }
    if (shown.length === 0) {
      if (p.empty) p.empty();
      else BasicText("No tags.", { as: "p" });
    }
  });
};
```

The setup of a Vue component runs once, and its template follows. A composable has no setup: the whole function runs again when something changes that it reads. So what `setup` made once goes into `remember`, and everything that is calculated just stands there.

## State

| In Vue | Here |
|---|---|
| `ref(0)` | `remember(() => mutableStateOf(0))`. Always `.value`, also where a template left it out |
| `reactive({ name: "" })` | One state with an object that is replaced: `form.value = { ...form.value, name }`. Or one state per field |
| `ref([])` with `push()` | `mutableStateListOf()`. The list is followed, its items are not: replace an item |
| `new Map()` or `new Set()` in a `ref` | `mutableStateMapOf()`, `mutableStateSetOf()` |
| `shallowRef`, `markRaw`, `toRaw` | `mutableStateOf()`. It never looks inside of a value |
| `computed(() => ...)` | A `const`. `remember(() => derivedStateOf(() => ...))` when it is expensive, or changes less often than what it reads |
| `computed({ get, set })` | The value and a function that changes it |
| `watch(id, load)` | `LaunchedEffect(id, async ({ signal }) => { ... })`. It also runs at the start |
| `watch()` that sets another `ref` | No effect: calculate it, or write both in the handler. To start over: `remember(id, () => mutableStateOf(""))` |
| `watchEffect()` | `LaunchedEffect()` with the values it reads as keys. They are not found by themselves |
| `onWatcherCleanup()` | The `signal` of `LaunchedEffect()`, or what `DisposableEffect()` returns |
| `flush: "post"` | Nothing. Effects run after the page is updated |
| `onMounted()` with `onUnmounted()` | `DisposableEffect(true, () => { ...; return () => { ... }; })` |
| `nextTick()` | `flushSync()` in a handler. In an effect the page is up to date |
| `useTemplateRef("field")` | `rememberElementRef()` with `Modifier.ref(field)`, or `FocusRequester` for the focus |
| A composable `useCounter()` | A function `rememberCounter()`. With another name its state is lost |
| `provide()` and `inject()` | `compositionLocalOf()`, `CompositionLocalProvider()`, and `.current`, read while composing |
| `useLocalStorage()` of VueUse | `storedStateOf()` from `compose-typescript/storage`, at the top of a file |

## Templates

| In Vue | Here |
|---|---|
| `{{ name }}` | `Text(name)` |
| `v-if`, `v-else-if`, `v-else` | `if` and `else` |
| `v-show` | `if` as well. To keep what is inside: `Modifier.css({ display: isOpen ? "block" : "none" })` |
| `v-for="tag in tags" :key="tag.id"` | `for (const tag of tags) key(tag.id, () => TagRow(tag))` |
| `v-for="n in 5"` | A loop from 1 to 5, not from 0 |
| `:class="{ active }"`, `:style` | `base.then(isActive ? active : undefined)`, `Modifier.style()` |
| `v-model` on a field | `value: name.value, onValueChange: (text) => { name.value = text; }` |
| `v-model.trim`, `.number` | Keep the text as it is typed, and read it trimmed or as a number where it is used |
| `v-model.lazy` | Keep a state of its own for the text, and hand it on in `onBlur` and `onSubmit` |
| `v-model` on a component, `defineModel()` | Two options: `value` and `onValueChange`. The state stays with the caller |
| `defineProps()` and `withDefaults()` | An interface, and `const { size = 24 } = p` |
| `defineEmits()` | A function per event: `onSelect: (id: number) => void` |
| `<slot />` | `content: () => void`, the last argument |
| `<slot name="header">` | `header?: () => void`, called with `p.header?.()` |
| `<slot :item="item">` | `row: (item: Item) => void` |
| Attributes that fall through to the root | `modifier?: ModifierChain`, put on the root with `look.overrideWith(p.modifier)` |
| `@click.stop`, `@submit.prevent` | `Modifier.on("click", (event) => event.stopPropagation())`. `Form` prevents by itself |
| `@keydown.enter` in a field | `onSubmit` of the field |
| `defineExpose()` | An object with state that the caller makes and passes in |
| A directive such as `v-focus` | `autofocus` of a field, or a function that returns `Modifier.attach({ name, value, setup })` |
| `<component :is>` | `switch`, with a plain call in each case |
| `<Teleport>` | Leave it out: `Dialog`, `DropdownMenu`, and `Tooltip` appear above everything |
| `<Transition>` | `AnimatedVisibility(isOpen, content)`, `Crossfade` or `AnimatedContent` for one in place of another |
| `<TransitionGroup>` | `AnimatedItems(items, { key }, content)` |
| `<KeepAlive>` | `rememberSaveableStateHolder()` |
| `defineAsyncComponent()` | `lazyComposable(() => import("./chart.ts"))` |
| `<Suspense>`, `await` in `setup` | A `ViewModel` with a state for loading, and an `if` |
| `v-html` | Nothing. See the end of [html-and-css.md](html-and-css.md) |
| `:deep()` | An option of the child: `modifier`, `colors`, or `parts` |
| `v-bind()` in CSS | The value in the `Modifier` |

## Pinia

| In Pinia | Here |
|---|---|
| A store that one page uses | A `ViewModel` with `rememberViewModel()` |
| A store for the whole app | A class or an object with `mutableStateOf()`, made at the top of a file |
| `state`, `getters`, `actions` | States, `get` accessors, and arrow functions |
| `storeToRefs()` | Nothing. Read `session.user.value` where it is needed |
| `$patch()`, `$reset()` | Set the states one after the other. They lead to one update |
| `$subscribe()`, a plugin that persists | `storedStateOf()` in place of `mutableStateOf()` |

A store at the top of a file is shared by all visitors when a page is made per request. There, what belongs to one visitor comes from `load()`.

## Vue Router and Nuxt

| In Vue Router or Nuxt | Here |
|---|---|
| A route in a list, `pages/users/[id].vue` | `src/pages/users/[id].ts`. Every address has a file |
| `[...slug].vue`, `:path(.*)*`, `[[lang]]`, `[id]-[tab].vue` | Not there. One file per depth, such as `[folder]/[slug].ts`, that calls the same composable |
| Nested routes with `<RouterView>` or `<NuxtPage>` | One `layout` for all pages in `createApp()`. For a part of them, a composable that each of these pages calls |
| `<RouterLink :to>`, `<NuxtLink>` | `Link({ href }, content)` with the address. Routes have no names |
| `active-class` | `rememberIsCurrentPath("/users")` for the look. `Link` says `aria-current` by itself |
| `createWebHashHistory()`, addresses such as `/#/users` | Real addresses, `/users`. Ask whether old ones are still used. The host has to answer every address with `index.html` |
| `useRoute()` | `params` of the page, `rememberRoute()` elsewhere, and `rememberQuery("tab")` |
| `router.push()`, `router.replace()` | `LocalRouter.current`, read while composing, then `router.navigate("/users", { replace: true })` |
| `beforeEach()`, `middleware/` | `redirect()` in `load()`, or `middleware()` from `compose-typescript/server`. In an app without a server, ask in the layout |
| `onBeforeRouteLeave()` | `rememberNavigationBlocker(hasChanges)` |
| `useFetch()`, `useAsyncData()` | `load()` of the page. With `lazy` or `server: false`, a `ViewModel` |
| `useState()` of Nuxt | A state at the top of a file for the browser, `load()` for what a visitor brings |
| `useHead()`, `useSeoMeta()` | `meta` of the page |
| `definePageMeta({ layout })` | The layout asks for `rememberRoute().path` |
| `routeRules`, `ssr: false`, `nuxt generate` | `rendering` of the page: `"export"`, `"server"`, or `"browser"` |
| `server/api/users.get.ts` | `src/api/users.ts` with `apiRoute({ get: () => ... })` |
| `runtimeConfig` | `import.meta.env.VITE_...` for the browser, `process.env` in `src/server/` |
| `error.vue` | `src/pages/404.ts`, and `error` in `createApp()` |
| `<NuxtImg>` | `Image`, with `sizes` and `srcSet` |

An app of Vue Router without Nuxt is made in the browser. That is `createApp({ rendering: "browser" })`, and it has no `load()`.

## When to stick with Vue

Keep Vue when the app lives from a library of components that exists only for Vue, or from many Nuxt modules. Say so before you convert anything.
