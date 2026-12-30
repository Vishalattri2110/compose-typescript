---
title: Project structure
description: Where a file goes, from a single page to an app with many screens, and a test that keeps it that way.
---
Only a few places have a meaning for the framework. Everything else is yours, so begin small and divide a folder when you can no longer find things in it.

## What the framework looks for

| Place | What it means |
|---|---|
| `src/main.ts` | Where the app starts, with `createApp()` |
| a folder named `pages` | Every file in it is a page. The glob in `createApp()` says where the folder is |
| `src/server.ts`, `src/server/`, `src/api/` | [Code for the server](/docs/server). It never gets into the browser, and the build stops when a composable imports it |
| `public/` | Files that keep their name, such as `robots.txt` |

## A small project

One folder for the pages and one for what they share is enough for a website or a first version.

```text
src/
  main.ts
  pages/          index.ts, about.ts, projects/[slug].ts
  components/     site-header.ts, project-card.ts
  data/           projects.ts
  theme.ts
```

## When it grows

First divide by **layer**, as in [ViewModels and layers](/docs/architecture#three-layers). Then divide each layer by **feature**: the part of the app that people would name, such as orders or settings.

```text
src/
  main.ts
  domain/
    orders/             order.ts, order-repository.ts
  data/
    orders/             order-api.ts
  presentation/
    pages/orders/       index.ts, [id].ts
    orders/             orders-screen.ts, orders-view-model.ts, order-row.ts
    layout/             app-layout.ts, navigation.ts
    shared/             empty-list.ts
    theme/              theme.ts, icons.ts
  di/                   container.ts
  resources/            strings.ts, values/, values-id/
tests/
```

- **A page is short.** It has the address, `load()`, and `meta()`, and calls a screen. The screen is in the folder of its feature, so it can be tested and moved without its address.
- **What changes together lies together.** The screen, its ViewModel, and the rows that only it uses are in one folder.
- **`shared/` is for what two features really use.** One feature uses it? Then it belongs there. A folder named `utils` soon has everything in it.
- **One feature does not reach into another.** When orders need something of products, it moves to `domain/` or to `shared/`.
- **Every file has one topic**, and its name says which: `order-row.ts` has `OrderRow`. A file that needs a table of contents wants to be a folder.
- Files are named in small letters with dashes, and composables begin with a capital letter.

Tests can lie next to the code or in `tests/`. The templates use `tests/`.

## A test that keeps it that way

Folders do not stop anybody. This test does: it reads the imports of every file and names those that go the wrong way.

```ts tests/architecture.test.ts
import { expect, test } from "vitest";

const files = import.meta.glob<string>("../src/**/*.ts", { query: "?raw", import: "default", eager: true });

/** What each layer may import. */
const MAY_KNOW: Record<string, string[]> = {
  domain: ["domain"],
  data: ["domain", "data"],
  // "server" is for load() and actions of a page. The build stops when a composable uses it.
  presentation: ["domain", "presentation", "resources", "di", "server"],
};

test("no layer knows more than it should", () => {
  const wrong: string[] = [];
  for (const [file, code] of Object.entries(files)) {
    const [, , layer] = file.split("/");
    for (const [, target] of code.matchAll(/from "(\.[^"]+)"/g)) {
      const [, , to] = new URL(target, `file://${file.slice(2)}`).pathname.split("/");
      if (MAY_KNOW[layer] && !MAY_KNOW[layer].includes(to)) wrong.push(`${file} imports ${target}`);
    }
  }
  expect(wrong).toEqual([]);
});
```

## Moving an existing project

1. Commit your work, and add the test above with the rules that you want. It fails, and its list is your plan.
2. Move one feature at a time, tests and build after each. Your editor changes the imports when you move a file.
3. Do nothing else in the same commit. Then `git log --follow` still finds the history of a file.

Pages keep their addresses as long as they stay in the same place below `pages`.
