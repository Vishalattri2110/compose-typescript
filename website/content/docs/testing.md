---
title: Testing
description: Composables run in a simulated browser, ViewModels need no browser at all, and devices can be faked.
---
The examples use Vitest with happy-dom, like the tests of the framework. The plugin has to be there too, because without it composables have no keys.

```bash
npm install --save-dev vitest happy-dom
```

```ts vitest.config.ts
import composeTs from "compose-typescript/vite";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [composeTs({ prerender: false })],
  test: { environment: "happy-dom" },
});
```

## A composable

`renderWithRouter()` from `compose-typescript/testing` puts content on the page, as if it were shown at an address. State changes appear a moment later; `flushSync()` applies them at once.

```ts tests/counter.test.ts
import { flushSync, mutableStateOf, remember } from "compose-typescript";
import { Button, Text } from "compose-typescript/ui";
import { renderWithRouter } from "compose-typescript/testing";
import { expect, test } from "vitest";

const Counter = () => {
  const count = remember(() => mutableStateOf(0));
  Button({ onClick: () => count.value++ }, () => Text(`Pressed ${count.value} times`));
};

test("counts", () => {
  const screen = renderWithRouter(() => Counter(), { url: "/" });
  const button = screen.container.querySelector("button")!;
  button.click();
  flushSync();
  expect(button.textContent).toBe("Pressed 1 times");
  screen.dispose();
});
```

The content is written as `() => Counter()`, and not as `Counter`, so that the plugin sees the call.

A simulated browser has no layout: every width is 0. Test what depends on sizes, gestures, or CSS in a real browser.

## The HTML

`renderToString()` runs a composable the way the build does. Use it to check that content is in the HTML before any script runs.

```ts tests/html.test.ts
import { renderToString } from "compose-typescript";
import { Text } from "compose-typescript/ui";
import { expect, test } from "vitest";

test("is a heading", () => {
  const { html } = renderToString(() => Text("Prices", { as: "h1" }));
  expect(html).toMatch(/^<h1.*>Prices<\/h1>$/);
});
```

## How much runs

A small change should stay small. `countRuns()` counts the composables that an action makes run.

```ts tests/runs.test.ts
import { Column, mutableStateOf, type MutableState } from "compose-typescript";
import { Button, Text } from "compose-typescript/ui";
import { countRuns, renderWithRouter } from "compose-typescript/testing";
import { expect, test } from "vitest";

const Likes = (count: MutableState<number>) => {
  Button({ onClick: () => count.value++ }, () => Text(`${count.value} likes`));
};

test("a like does not run the whole page", async () => {
  const count = mutableStateOf(0);
  const screen = renderWithRouter(() => Column(() => {
    Text("A long article");
    Likes(count);
  }));
  const { byName } = await countRuns(() => screen.container.querySelector("button")!.click());
  expect(byName.map(([name]) => name)).not.toContain("Column");
  screen.dispose();
});
```

`expectRuns()` says it in one line, and names what ran when it fails. A number is exact, `atMost` is a limit, and `total` is everything together. Names that you leave out are not looked at.

```ts tests/total-runs.test.ts
import { Column, mutableStateOf } from "compose-typescript";
import { Text } from "compose-typescript/ui";
import { expectRuns, renderWithRouter } from "compose-typescript/testing";
import { test } from "vitest";

test("a new total runs one text", async () => {
  const total = mutableStateOf(0);
  const Total = () => Text(`Total ${total.value}`);
  const screen = renderWithRouter(() => Column(() => {
    Text("Cart");
    Total();
  }));
  await expectRuns(() => { total.value = 5; }, { Total: 1, Column: 0, total: { atMost: 3 } });
  screen.dispose();
});
```

Write one after you have repaired something slow, so that it stays repaired.

## Nothing stays behind

`expectNoLeaks()` opens a page and leaves it five times. It fails when timers, listeners on the window, requests, or connections go on afterwards, with the line that started them. In Node, it also fails when ViewModels stay in memory.

```ts tests/leaks.test.ts
import { DisposableEffect } from "compose-typescript";
import { Text } from "compose-typescript/ui";
import { expectNoLeaks } from "compose-typescript/testing";
import { test } from "vitest";

const Clock = () => {
  DisposableEffect("tick", () => {
    const timer = setInterval(() => {}, 1000);
    return () => clearInterval(timer);
  });
  Text("Clock");
};

test("the clock stops", async () => {
  await expectNoLeaks(() => Clock(), { url: "/clock" });
});
```

| Option | What it does |
|---|---|
| `url` | The address of the page |
| `times` | How often it is opened, at least 3. The default is 5 |
| `use` | What somebody does before leaving, such as `({ container }) => container.querySelector("button")!.click()` |

Something that is started once for the whole app does not count. What is about to end gets a second. Use real timers for it, and not `vi.useFakeTimers()`. The [developer panel](/docs/dev-panel#stays-in-memory) finds the same while you work.

## A ViewModel

It is a class, so make one and call its functions. Give it a repository that answers from memory.

```ts tests/articles.test.ts
import { UiState, ViewModel, mutableStateOf } from "compose-typescript";
import { expect, test, vi } from "vitest";

class TitlesViewModel extends ViewModel {
  readonly titles = mutableStateOf<UiState<string[]>>(UiState.loading);
  constructor(load: (signal: AbortSignal) => Promise<string[]>) {
    super();
    this.viewModelScope.launch(async (signal) => { this.titles.value = UiState.success(await load(signal)); });
  }
}

test("shows what the repository has", async () => {
  const vm = new TitlesViewModel(async () => ["Rain"]);
  await vi.waitFor(() => expect(vm.titles.value).toEqual({ status: "success", data: ["Rain"] }));
  vm.clear();
});
```

## Permissions, devices, and media

A test cannot press "Allow". The fakes replace the functions of the browser underneath, so your code stays as it is.

| Import | Fakes |
|---|---|
| `compose-typescript/permissions/testing` | permissions, with what the person answers |
| `compose-typescript/device/testing` | camera, microphone, location, clipboard, sharing, notifications, network, battery, and more |
| `compose-typescript/video/testing`, `compose-typescript/audio/testing` | playback and recording |

Call `restoreBrowser()` after each test.

## Things that leave

What closes stays on the page until its animation is over, in happy-dom too: a message, a dialog, an item of a list. Wait for it with `vi.waitFor`, or ask for less motion in all tests, and it is gone at once:

```ts vitest.config.ts
import composeTs from "compose-typescript/vite";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [composeTs({ prerender: false })],
  test: {
    environment: "happy-dom",
    environmentOptions: { happyDOM: { settings: { device: { prefersReducedMotion: "reduce" } } } },
  },
});
```

For animations, `setFrameClock(createManualFrameClock())` gives you a clock that only moves when you tell it to. Both are in `compose-typescript/testing`.
