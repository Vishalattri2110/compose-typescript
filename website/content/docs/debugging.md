---
title: Debugging
description: Stop the code at a line and look at the values, in VS Code, in Chrome, and on the server.
---
A breakpoint in a TypeScript file of your project stops at that line: in a composable, in its content, in an event handler, in a ViewModel, and in `load()`. The plugin of the framework changes your code before the browser gets it, and leaves a map that leads back to your file.

For the number of runs, the tree of composables, and what is remembered, open the [developer panel](/docs/dev-panel) instead.

## In VS Code

New projects have `.vscode/launch.json`. Click next to a line number, so a red dot appears, and press F5. That starts the dev server and Chrome, and both stop at your dots.

In a project that is older, make the file yourself:

```json .vscode/launch.json
{
  "version": "0.2.0",
  "configurations": [
    {
      "name": "App: server and browser",
      "type": "node",
      "request": "launch",
      "runtimeExecutable": "npm",
      "runtimeArgs": ["run", "dev"],
      "console": "integratedTerminal",
      "env": { "NO_COLOR": "1" },
      "skipFiles": ["<node_internals>/**", "**/node_modules/**"],
      "serverReadyAction": {
        "pattern": "Local: +(https?://\\S+)",
        "uriFormat": "%s",
        "action": "debugWithChrome",
        "killOnServerStop": true
      }
    }
  ]
}
```

`skipFiles` keeps "Step into" out of the framework, so it goes on in your own code.

## In the browser

Open the tools of the browser, then "Sources". `Cmd+P` or `Ctrl+P` finds your file by its name, for example `cart.ts`. A click on a line number sets the breakpoint. A right click offers two more kinds that help with composables, because those run often:

- a **condition**, such as `id === 7`, so it only stops for one row
- a **logpoint**, which writes a value into the console and does not stop.

## On the server

`load()`, `actions`, and the routes in `src/api` run in Node while you develop. Without VS Code, start the dev server with the inspector, and open `chrome://inspect` in Chrome:

```bash
node --inspect node_modules/vite/bin/vite.js
```

A page with `rendering = "export"` calls `load()` when the page is asked for, so reload the page to get there.

## What looks strange at first

- The list of calls shows the composables around yours only the first time. Later a composable runs again by itself, without its parents, so the list is short.
- A composable that is skipped does not stop. If it should have run, the [developer panel](/docs/dev-panel) says why it did not.
- State has its value in `.value`. While the code stands still, hover over `count.value` and not over `count`.
- After an edit, hot reload brings new code. Breakpoints move along; if one seems stuck, reload the page.
