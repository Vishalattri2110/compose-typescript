---
title: Versions
description: What may change in which version, and what happens to old names.
---
The three packages, `compose-typescript`, `create-compose-typescript`, and `compose-typescript-pictures`, always have the same version. What changed is in the [list of changes](https://github.com/ahmadnathanfirdaus/compose-typescript/blob/main/CHANGELOG.md).

## What is promised

| Version | What may change |
|---|---|
| `1.0.1` to `1.0.2` | Repairs |
| `1.0` to `1.1` | New things that nobody has to use. Your code goes on working |
| `1.x` to `2.0` | Names and behavior. This page lists all of it, and a command changes what a computer can change |

`"compose-typescript": "^1.0.0"` in `package.json` takes the first two kinds.

These stay the same in all of `1.x`:

- every name that you can import, with its options, except those in the next list
- [what a page exports](/docs/pages#what-a-page-exports), and how the names of files and folders become addresses. All other names of exports are kept for later
- the options of `composeTs()`, the commands and their options, and the variables `PORT`, `HOST`, `ORIGIN`, `TRUST_PROXY`, and `SHARE_IMAGE_KEY`
- the names by which composables are found: a capital letter, `remember...`, and `...AsState`
- the CSS variables of the themes, `--ui-...` and `--material-...`, and [the attributes and `--k-` variables for your own CSS](/docs/styling#names-for-your-own-css)
- what was stored: sessions, passkeys, `storedStateOf()`, records of uploads, views of tables, and the fields of a push message. A later `1.x` reads what an earlier one wrote

## What may change in any 1.x

- `compose-typescript/building-blocks`, from `1.0` to `1.1` but not from `1.0.1` to `1.0.2`. The list of changes names it. A package that uses it asks for `~1.0.0`
- `compose-typescript/runtime` and `compose-typescript/hot`. Only the Vite plugin uses them
- everything whose description in your editor begins with `@internal`
- files that you only reach with a path into the package, such as `compose-typescript/src/...`
- class names, all other `data-k-` attributes and `--k-` variables, and the order of elements inside a component
- how components look in details, such as a shade or a pixel. A larger change to the look comes with an option, or with `2.0`
- when the browser takes over a page that is already shown, and when effects first run. What stays is that the HTML is there before
- whether a `Link` changes the page or loads it anew, and with that whether the layout keeps its state from one page to every other
- what the ids of `rememberId()` look like
- the texts of errors and hints, the developer panel, and what is in `dist-report.json`

Do not write tests that compare the HTML of a component with a copy. Find things by their role and their words, as people do.

Two things count as new, not as changed:

- **A new value where the framework tells you something**, such as another kind of error. Give a `switch` a `default`.
- **A new hint**, in the dev server or in the recommended rules for ESLint. It can make a check fail that passed before.

Repairs can change what you see when the old behavior was a mistake. When many people may have relied on it, the list of changes says so at the top.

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

## Repairs

Only the newest version gets repairs. Report a mistake in the [issues](https://github.com/ahmadnathanfirdaus/compose-typescript/issues), if possible with a small example.

## What it needs

Vite 8 and Node 22.12, or newer. A version like `1.1` can ask for a newer one, once the old one gets no more repairs from its makers. [Browsers and limits](/docs/browsers) says which browsers work.
