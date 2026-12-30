---
title: State and effects
description: Values that the page follows, how long they live, and code that has to run next to the page.
---
## State

`mutableStateOf()` holds a value in `.value`. Whoever reads it while composing follows it.

```ts
const name = mutableStateOf("Ayu");
name.value = "Budi"; // everything that read name.value runs again
```

In Kotlin, `by` hides the `.value`. TypeScript has nothing like it, so you always write it.

Setting the same value again does nothing. "The same" means the same number or text, or the same object. To compare the contents, pass `structuralEqualityPolicy()` as the second argument.

Changes that happen together lead to one recomposition, a moment later. When a test or an event handler needs the result at once, call `flushSync()`.

### Derived state

`derivedStateOf()` calculates a value from other state. Its readers only run again when the result changes. That is useful when something changes often and you only care about a part of it.

::example concepts/derived

## Remember

A variable inside a composable is made anew on every run. `remember` keeps it for as long as the composable is on the page. With keys in front, it calculates again when one of them changes.

```ts
const Results = (query: string) => {
  const shown = remember(query, () => mutableStateOf(20)); // starts at 20 again for another query
  Button({ onClick: () => { shown.value += 20; } }, () => Text(`Show more than ${shown.value}`));
};
```

### Longer than the composable

| Function | Survives | Holds |
|---|---|---|
| `remember` | recomposition | anything |
| `rememberSaveable` | also a reload, and coming back with the back button | what fits into JSON, and state with such values |
| `storedStateOf` | also closing the browser | what fits into JSON |
| `retain` | leaving the page and coming back, but not a reload | anything, such as a player or a loaded list |

`rememberSaveable` belongs to one step of the browser history. Opening the same page through a link starts clean. The values are stored in the browser without encryption, so keep passwords in `remember`.

> On an exported page the saved value arrives right after the page has come to life, because the HTML is the same for everyone. An effect may see the initial value first.

### For good

`storedStateOf` is a state whose value is still there after the browser was closed. It is closest to DataStore on Android. It needs no composable, so it can stand at the top of a file, or in a ViewModel.

```ts
import { storedStateOf } from "compose-typescript/storage";
import { Switch } from "compose-typescript/ui";

export const reader = storedStateOf("reader", { size: "m", serif: false });

const Settings = () => {
  Switch({ label: "Serif", checked: reader.value.serif, onCheckedChange: (serif) => { reader.value = { ...reader.value, serif }; } });
};
```

- The first argument is its name in the browser. The same name gives the same state, wherever you write it.
- Other tabs follow. With `{ in: "session" }` the value belongs to one tab, and ends with it.
- What fits into JSON can be kept: plain objects, lists, texts, numbers, `true`, `false`, and `null`.
- `reader.clear()` goes back to the default. `clearStoredState()` does that for everything. Call it when somebody signs out.
- When the browser refuses to store something, the value counts until the page is closed.

What comes back from the browser may be old or damaged, so it is checked. It has to be of the same kind as the default, and an object gets what is missing in it from there. For more than that there are options:

```ts
interface Reader { size: "s" | "m" | "l"; serif: boolean }

const isReader = (value: any): value is Reader => ["s", "m", "l"].includes(value?.size) && typeof value.serif === "boolean";

const reader = storedStateOf<Reader>("reader", { size: "m", serif: false }, {
  // A function that gives back the value or undefined, or a schema of Zod, Valibot, or ArkType.
  schema: (stored) => (isReader(stored) ? stored : undefined),
  // Raise it when old values no longer fit.
  version: 2,
  migrate: (old, from) => (from === 1 ? { size: old, serif: false } : undefined),
  // Forget it when nobody has changed it for 30 days.
  expiresAfterMillis: 30 * 24 * 60 * 60 * 1000,
});
```

> On an exported page the HTML has the default, because it is the same for everyone. The stored value arrives right after the page has come to life. Where that moves something, wait for it with `isRestored`. In an effect, use `update()`, which starts from the stored value: `visits.update((n) => n + 1)`.

An app that already keeps something in `localStorage` goes on with it: `{ oldKey: "reader-settings" }` takes the JSON over once.

#### Many values, or large ones

`storedMapOf` keeps values by key in IndexedDB, for drafts, pictures, or a list for working offline. It is closest to a small table in Room.

```ts
import { storedMapOf } from "compose-typescript/storage";

interface Draft { text: string; picture: Blob | null }

export const drafts = storedMapOf<Draft>("drafts");

export const keepDraft = async (id: string, draft: Draft) => {
  await drafts.set(id, draft);
  return (await drafts.keys()).length;
};
```

It also has `get`, `delete`, `entries`, `clear`, and `setAll`, which writes all or nothing. Everything waits for the browser, so use it in a ViewModel or an event handler. `set` fails when there is no room left. It has no queries: for those, ask a server or load all entries.

Every script on the page can read what is stored. Keep passwords and tokens out of it.

### For parts that come and go

`rememberSaveable` lives as long as its place on the page. When one of several tabs is shown at a time, `rememberSaveableStateHolder()` keeps the values of the others under a name each:

```ts
const Sections = (tab: string, content: (tab: string) => void) => {
  const holder = rememberSaveableStateHolder();
  holder.SaveableStateProvider(tab, () => content(tab));
};
```

`holder.removeState(tab)` forgets one of them.

### An element

`rememberElementRef()` gives you the real element, for a library or a method that has no Modifier. It is there in effects and event handlers, and `null` while composing.

```ts
const Search = () => {
  const field = rememberElementRef<HTMLInputElement>();
  Element("input", { ref: field, attrs: { "aria-label": "Search" } });
  Button({ onClick: () => field.current?.focus() }, () => Text("Search"));
};
```

## Effects

Composables only describe the page. Code that does something else, such as listening to an event or loading data, belongs in an effect. Effects run once the page is updated, and never during the HTML export.

### LaunchedEffect

Runs an async function. When a key changes or the composable leaves, the `signal` is aborted. Pass it on to `fetch()`, and check it after every other `await`.

::example concepts/effect

### DisposableEffect

For everything that has to be undone. The function that you return cleans up.

```ts
const WindowWidth = () => {
  const width = remember(() => mutableStateOf(0));
  DisposableEffect(true, () => {
    const update = () => { width.value = innerWidth; };
    update();
    addEventListener("resize", update);
    return () => removeEventListener("resize", update);
  });
  Text(`${width.value} px`);
};
```

An effect needs at least one key. Pass `true` when it should run only once.

### The latest value

An effect that runs for a long time keeps the values from its start. `rememberUpdatedState()` hands it the latest one, without starting it again:

```ts
const Every = (seconds: number, action: () => void) => {
  const latest = rememberUpdatedState(action);
  DisposableEffect(seconds, () => {
    const timer = setInterval(() => latest.value(), seconds * 1000);
    return () => clearInterval(timer);
  });
};
```

### From an event

An event handler is not a composable, so it cannot start an effect. `rememberCoroutineScope()` gives it a scope that is cancelled when the composable leaves.

```ts
const SaveButton = (save: (signal: AbortSignal) => Promise<void>) => {
  const scope = rememberCoroutineScope();
  Button({ onClick: () => scope.launch((signal) => save(signal)) }, () => Text("Save"));
};
```

### Bridges

- `SideEffect()` runs after every composition, to hand state to code outside of the framework.
- `produceState()` is state that an async function fills.
- `snapshotFlow()` turns state into something to loop over with `for await`.
- `collectAsState()` follows a source that has a `subscribe` function or can be looped over.

## CompositionLocal

Some values are needed in many places: the language, a unit, a set of words. A CompositionLocal hands them down without an argument in every call between.

```ts
const LocalUnit = compositionLocalOf(() => "km");

const Distance = (value: number) => Text(`${value} ${LocalUnit.current}`);

const Trip = () => {
  CompositionLocalProvider([LocalUnit.provides("miles")], () => Distance(26));
};
```

When the value changes, only the composables that read it run again. For values that practically never change, `staticCompositionLocalOf()` saves the tracking. A change then runs everything inside the provider.

Use it for things that belong to the surroundings. An argument is easier to follow for everything else.
