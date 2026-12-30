---
title: Versions
description: What may change in which version, and what happens to old names.
---
Both packages, `compose-typescript` and `create-compose-typescript`, always have the same version. What changed is in the [list of changes](https://github.com/ahmadnathanfirdaus/compose-typescript/blob/main/CHANGELOG.md).

## Before 1.0

| Version | What may change |
|---|---|
| `0.3.x` to the next `0.3.x` | Repairs, and new things that nobody has to use. Your code goes on working |
| `0.3` to `0.4` | Names and behavior may change. This page lists all of it, and a command where a computer can do it |

`"compose-typescript": "^0.3.0"` in `package.json` only takes the first kind.

Until 1.0 an old name goes away at once, so there is only one way to write something. TypeScript shows every place that has to change.

## From 0.3 to 1.0

Some names and options are different. [From 0.3 to 1.0](/docs/moving-from-0-3) has all of them, and a command that changes most.

## From 0.2 to 0.3

No name went away, so most projects only change the number in `package.json`. Look at your code if you have one of these:

| In your project | What is different |
|---|---|
| A file `src/server.ts`, or a folder `src/server` | They are for the [server](/docs/server) now, and never get into the browser. The build stops when code of the browser uses something from them. Give yours another name if it is something else, or name another file with `composeTs({ server: "/src/my-server.ts" })` |
| A folder `src/api` | Nothing changes, unless you add `src/server.ts`. From then on it holds the routes of your API |
| A test that makes the argument of `load()` itself, for a page with `rendering = "server"` | It also has `get` and `clientAddress` |
| A list with a text for every `during` of an `ErrorReport` | There are two more: `"action"` and `"request"` |
| A data table with local paging, whose `pageSizes` do not include 20 | It begins with the first of them. `initialPageSize` chooses another one |
| Visitors with a browser that does not know `modulepreload` | A build has no polyfill for it anymore. `build.modulePreload` in the Vite config brings it back |

Coming from 0.1? Do [Moving from 0.1](/docs/moving-from-0-1) first.

## What counts as public

Everything you can import from `compose-typescript` and the other entries in its `package.json`. These may change at any time:

- the class names and `data-k-` attributes in the HTML, and the order of elements inside a component
- files you only reach with a path into the package, such as `compose-typescript/src/...`
- how Compose UI looks in details, such as a shade or a pixel. Larger changes to the look only come with a version like `0.4`

Do not write tests that compare the HTML of a component with a copy. Find things by their role and their words, as people do.

## Repairs

Only the newest version gets repairs. Report a mistake in the [issues](https://github.com/ahmadnathanfirdaus/compose-typescript/issues), if possible with a small example.

## What it needs

Vite 8 and Node 22.12, or newer. When a version like `0.4` needs more, the list of changes says so. [Browsers and limits](/docs/browsers) says which browsers work.
