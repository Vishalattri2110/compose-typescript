<picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/ahmadnathanfirdaus/compose-typescript/main/.github/logo-dark.svg"><img src="https://raw.githubusercontent.com/ahmadnathanfirdaus/compose-typescript/main/.github/logo-light.svg" width="72" height="72" alt=""></picture>

# Compose TypeScript

A TypeScript web framework that is written like Jetpack Compose. The result is plain HTML and CSS, not canvas or Wasm.

Status: **1.0**. Names and options stay as they are until 2.0, and [Versions](https://ahmadnathanfirdaus.github.io/compose-typescript/docs/versions) says what that covers. It runs the [sample projects](#sample-projects) below, which are large, but few people have used it so far, and [phones and screen readers](https://github.com/ahmadnathanfirdaus/compose-typescript/blob/main/docs/device-checks.md) still need people to try them. It does not come from Microsoft, Google, or JetBrains.

```ts
import { Column, Modifier, mutableStateOf, remember } from "compose-typescript";
import { Button, Text } from "compose-typescript/ui";

const HomePage = () => {
  const count = remember(() => mutableStateOf(0));

  Column({ modifier: Modifier.fillMaxWidth().padding(24) }, () => {
    Text(`Clicked ${count.value} times`);
    Button({ onClick: () => count.value++ }, () => Text("Add"));
  });
};
export default HomePage;
```

**[Documentation](https://ahmadnathanfirdaus.github.io/compose-typescript/)** of the framework, and of its two design systems, **[Compose UI](https://ahmadnathanfirdaus.github.io/compose-typescript/ui/)** and **[Compose Material](https://ahmadnathanfirdaus.github.io/compose-typescript/material/)**, with live examples, and a **[playground](https://ahmadnathanfirdaus.github.io/compose-typescript/playground)** to try it without installing anything.

## What is in it

| | |
|---|---|
| Pages | Exported to HTML, made per request on Node, Bun, Vercel, Netlify, or Cloudflare, or in the browser. Data, forms that work without JavaScript, API routes, middleware, sessions, and passkeys |
| Components | About 100 in each design system, for the mouse, the finger, the keyboard, and screen readers, or your own look on the Basic ones |
| Texts | Markdown, also while it still arrives, and an editor that people write in |
| Pictures and media | Smaller pictures, pictures for shared links, cropping, video, audio, and recording |
| Apps | Installing, working offline, push messages, languages, dates, charts, and uploads that go on after a lost connection |
| While you work | A panel that shows waste, leaks, and requests, hot reload that keeps the state, helpers for tests, ESLint rules, and an extension for VS Code |
| Other sites | A composable as a custom element in React, in WordPress, or in plain HTML |

An app only downloads what it uses. Coming from [Jetpack Compose](https://ahmadnathanfirdaus.github.io/compose-typescript/docs/compose) or from [React](https://ahmadnathanfirdaus.github.io/compose-typescript/docs/react)? There is a page for each that puts both next to each other. From an earlier version, `npx compose-typescript migrate` does [most of the way](https://ahmadnathanfirdaus.github.io/compose-typescript/docs/moving-from-0-3).

## Start a project

You need Node 22.12 or newer.

```bash
npm create compose-typescript@latest
```

It asks for a folder, what you want to make, and which design system you want to use, and writes the files. `npm init compose-typescript`, `npx create-compose-typescript`, and `bun create compose-typescript` do the same. To answer in advance:

```bash
npm create compose-typescript@latest my-app -- --template app --design material
```

| `--template` | What you get |
|---|---|
| `site` | a website: pages that are exported to HTML, with a layout, and data that is loaded while building |
| `app` | an app that runs in the browser, with a ViewModel, the layers domain, data, and presentation, and tests |
| `library` | a package of components for others, with a page to try them, and tests |

| `--design` | What it looks like |
|---|---|
| `compose-ui` | Compose UI, where height says what can be pressed |
| `material` | Compose Material, the components of Material Design |
| `none` | a design of your own: a theme, and components drawn on the Basic ones. Nothing of a design system is downloaded |

## Add it to a project

```bash
npm install compose-typescript
npm install --save-dev vite typescript
```

You need Vite 8 or newer. Its plugin does the work of the Compose compiler:

```ts
import { defineConfig } from "vite";
import composeTs from "compose-typescript/vite";

export default defineConfig({ plugins: [composeTs()] });
```

The other files are in [Getting started](https://ahmadnathanfirdaus.github.io/compose-typescript/docs/getting-started).

## With an AI assistant

No model has learned this framework, so there is a skill for Claude Code, Cursor, Codex, and others in [`skills/`](https://github.com/ahmadnathanfirdaus/compose-typescript/tree/main/skills/compose-typescript). It comes with the package, and new projects point to it: [AI assistants](https://ahmadnathanfirdaus.github.io/compose-typescript/docs/ai-assistants). To add it to another project:

```bash
npx skills add ahmadnathanfirdaus/compose-typescript
```

## Sample projects

[Rukun](https://github.com/ahmadnathanfirdaus/rukun), a social network, [Teduh](https://github.com/ahmadnathanfirdaus/teduh), the website of a car maker, and [Two shops](https://github.com/ahmadnathanfirdaus/two-shops), a back office. [Pictures, and what to look at in each](https://ahmadnathanfirdaus.github.io/compose-typescript/samples).

## Working on the framework

Help is welcome, also without code: [CONTRIBUTING.md](https://github.com/ahmadnathanfirdaus/compose-typescript/blob/main/CONTRIBUTING.md) says how, and the [roadmap](https://github.com/ahmadnathanfirdaus/compose-typescript/blob/main/docs/roadmap.md) says what comes next. Trying the components [on a phone or with a screen reader](https://github.com/ahmadnathanfirdaus/compose-typescript/blob/main/docs/device-checks.md) helps most. Questions go to [Discussions](https://github.com/ahmadnathanfirdaus/compose-typescript/discussions).

You need [Bun](https://bun.sh) 1.3+.

```bash
bun install
bun run test
bun run typecheck
```

To try changes in an app right away, run `bun link` here once, and use `"compose-typescript": "link:compose-typescript"` in the `package.json` of the app.

```text
src/                   the framework. Compose UI is in src/ui, Compose Material in src/material
plugin/                the Vite plugin: what the Compose compiler does, HTML export, server, hot reload, PWA
cli/                   npx compose-typescript migrate
create/                npm create compose-typescript, and its templates
pictures/              compose-typescript-pictures: smaller pictures, with codecs of others as Wasm
skills/                for AI assistants; scripts/make-skill-api.mjs writes the lists of names
vscode/                the extension for VS Code
website/               the documentation of all three
```

What changed is in [CHANGELOG.md](https://github.com/ahmadnathanfirdaus/compose-typescript/blob/main/CHANGELOG.md), and how to release in [docs/releasing.md](https://github.com/ahmadnathanfirdaus/compose-typescript/blob/main/docs/releasing.md).

## License

[Apache 2.0](https://github.com/ahmadnathanfirdaus/compose-typescript/blob/main/LICENSE). The animation formulas are translated from AndroidX, which has the same license. See [NOTICE](https://github.com/ahmadnathanfirdaus/compose-typescript/blob/main/NOTICE).
