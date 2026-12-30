---
title: Inside other sites
description: A composable as an element of its own, for WordPress, React, and plain HTML.
components: Slot
---
A page that was made with something else can have parts made with composables. Every part gets a shadow root: the styles of the page stay out, its own stay in, and it is found in the HTML as one element.

## An element of its own

```ts src/elements.ts
import { defineComposableElement } from "compose-typescript/embed";
import { Rating } from "compose-typescript/ui";

defineComposableElement("star-rating", {
  properties: { value: 0, max: 5, label: "Rating" },
  events: {} as { rate: number },
}, (element) => {
  Rating({
    label: element.label, value: element.value, max: element.max,
    onValueChange: (value) => {
      element.value = value;
      element.emit("rate", value);
    },
  });
});
```

```html index.html
<star-rating value="3" label="Food"></star-rating>
<script type="module" src="elements.js"></script>
```

::example embed/stars

- **Properties** have a usual value, which also says their type. A text, a number, and a boolean are attributes too: `maxPrice` is `max-price="20"`. A list or an object can only be set from a script, with `element.items = [...]`. An attribute is never read as HTML or as code.
- A number that is none becomes the usual value. A boolean is on when the attribute is there, unless it says `"false"`.
- A composable that reads `element.value` follows it, whoever changes it.
- **Events** reach the page with `addEventListener("rate", (e) => e.detail)`. `emit()` gives back `false` when a listener called `preventDefault()`.
- The tag needs a hyphen. Names that every element has, such as `title` and `hidden`, are taken.

It does not matter whether the element or the script is there first. Moving the element keeps its state. Taking it away runs the cleanups, and putting it back later starts anew.

### What the page writes inside

`Slot()` is the place for it. The content stays part of the page, which also styles it.

```ts
import { Column } from "compose-typescript";
import { defineComposableElement, Slot } from "compose-typescript/embed";
import { Card, Text } from "compose-typescript/ui";

defineComposableElement("opening-hours", { properties: { until: 18 } }, (element) => {
  Card(() => Column(() => {
    Slot({ name: "heading" }, () => Text("Opening hours"));
    Text(`Today until ${element.until}:00`);
    Slot();
  }));
});
```

```html index.html
<opening-hours until="20">
  <h2 slot="heading">Come by</h2>
  <p>Closed on holidays.</p>
</opening-hours>
```

People see what is inside while the script is on its way, and when it cannot run. So write something useful there, such as a link.

### A field in a form

With `formField: true` the element sends its `value` along with the form around it.

```ts
import { defineComposableElement } from "compose-typescript/embed";
import { TextField } from "compose-typescript/ui";

defineComposableElement("city-field", { properties: { value: "", label: "", disabled: false }, formField: true }, (element) => {
  TextField({
    label: element.label, value: element.value, enabled: !element.disabled,
    onValueChange: (text) => {
      element.value = text;
      element.setCustomValidity(text ? "" : "Choose a city.");
    },
  });
});
```

```html index.html
<form>
  <label for="city">City</label>
  <city-field id="city" name="city"></city-field>
</form>
```

Three names have a meaning then. `value` is what the form sends and resets. `disabled` is also on inside a `<fieldset disabled>`. `label` gets the words of the `<label>` when the page gives none, because a label outside of a shadow root cannot name a field inside.

## One file for the page

```ts vite.config.ts
import composeTs from "compose-typescript/vite";
import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  plugins: [composeTs({ prerender: false })],
  build: {
    rolldownOptions: { input: "src/elements.ts", output: { entryFileNames: "elements.js" } },
  },
});
```

`vite build` writes `dist/elements.js` with the styles in it. Fonts and larger pictures are files next to it. `vite` shows the elements in your own `index.html` while you work.

The rating above is 22 KB when compressed, of which about 16 KB are there for every element. Put all elements of a site into one file, so they share that, and also their state and their styles.

> Do not use `build.lib`. It leaves spaces in the file, and in some formats looks for fonts in the wrong folder.

When the file is on another domain than the page, that server has to allow it with `Access-Control-Allow-Origin`. A strict `Content-Security-Policy` needs the address in `script-src`, and no `unsafe-inline` for the styles.

## In WordPress

Upload the file, for example into the folder of your theme, and add a block "Custom HTML":

```html Custom HTML
<star-rating value="3" label="Food"></star-rating>
<script type="module" src="/wp-content/themes/my-theme/elements.js"></script>
```

The block can be on a page several times; the browser runs the file once. WordPress takes scripts out of what people write who are not allowed to use any HTML. Then load the file in the theme, and only the tag goes into the block.

> This was tried on plain HTML pages with styles for every tag, not in a real WordPress.

## Without an element

`renderIsolated()` is `renderComposable()` for a page that is not yours. It takes the same arguments.

```ts
import { renderIsolated } from "compose-typescript/embed";
import { Text } from "compose-typescript/ui";

const hello = renderIsolated(document.querySelector("#hello")!, () => Text("Hello"));
// When the page takes #hello away:
hello.dispose();
```

`renderComposable()` stays right for a page of your own. It has a reset for all tags and sets the look of `<body>`, so it is not for a page of somebody else, and not for two builds on one page.

## What the page still decides

| | |
|---|---|
| Light or dark | The part follows `color-scheme` in the CSS of the page, on any element around it. Without that it is light, also when the device is dark, because most such pages are |
| Language and direction | Both come from `lang` and `dir` around the element. For `lang="id-ID"` a [translation](/docs/languages#texts) called `id` is enough |
| Place and size | The element is a block. The page can give it a width, a margin, or `display: inline-block` |
| Values that you offer | CSS variables get through. With `colors: { accent: "var(--site-accent, teal)" }` in your [theme](/docs/themes), the page can say `star-rating { --site-accent: crimson; }` |

- Text sizes in `rem` count from what people chose in their browser, not from the `font-size` that the page gives `<html>`. Firefox does that since version 128.
- A theme gives the part its background as well. `globalStyles: { body: { background: "none" } }` lets the page show through.
- `theme`, `themes`, and `globalStyles` are options of both functions. In `globalStyles`, `html` and `body` mean the part.
- `setColorMode()` changes the parts of your build, and not the page. It is not stored.
- `Link()` works without a router. Its addresses belong to the page around, and the browser opens them. `LocalRouter` is there too: `navigate()` loads the other page, and `back()` goes to the one before.
- An address from an attribute may be `javascript:...`. `Link()`, `LinkButton()`, `Embed()`, paging, and `navigate()` refuse that. `Element("a", ...)` takes what it is given, so do not use it for such an address.
- [Forms that send themselves to the page](/docs/forms#sent-to-the-page-itself) need `createApp()`. In a part, send the values with a request.
- While a dialog is open, the page does not scroll. While something is dragged, the text of the page cannot be selected. Nothing else outside of the part changes, except that the names of your fonts are known to the page.

Two builds on one page do not disturb each other, also with different versions of the framework.

## What it does not do

- Tools that look for elements from outside, such as `document.querySelector()` and older test tools, stop at the shadow root. `element.shadowRoot` leads inside.
- The HTML of a part is made in the browser. A search engine that runs no scripts sees only what is written inside the element.
- An overlay with `dismissOnBack` adds a step to the history of the page. Leave that out where another router is in charge.
- It needs Safari 16.4, Chrome 99, Firefox 101, or newer. In older browsers `defineComposableElement()` does nothing, and people see what is inside the element.

## A composable in React

The element works in React 19 like any other: `<star-rating value={3} onrate={(e) => save(e.detail)} />`. Load the file with the definition before React renders, otherwise lists and objects arrive as text.

In a React app that is built with Vite you can also use a composable directly. Add `composeTs({ prerender: false })` to its plugins, next to the one of React.

```text src/composable.tsx
import { mutableStateOf } from "compose-typescript";
import { renderIsolated } from "compose-typescript/embed";
import { useEffect, useRef, useState } from "react";

interface ComposableProps<P> {
  content: (props: P) => void;
  props: P;
}

export function Composable<P>({ content, props }: ComposableProps<P>) {
  const element = useRef<HTMLDivElement>(null);
  const [latest] = useState(() => mutableStateOf(props));
  useEffect(() => {
    latest.value = props;
  });
  useEffect(() => {
    const part = renderIsolated(element.current!, () => content(latest.value));
    return () => part.dispose();
  }, [content, latest]);
  return <div ref={element} />;
}
```

```text src/order.tsx
<Composable content={PriceTable} props={{ plan, onChoose: setPlan }} />
```

New props change what is shown and keep what the composable remembers. Define `content` outside of the component. On a server it is an empty `<div>`, which the browser fills.

## A React component in a composable

```text src/react-part.ts
import { DisposableEffect, Element, SideEffect, remember, rememberElementRef } from "compose-typescript";
import { createElement, type ComponentType } from "react";
import { createRoot, type Root } from "react-dom/client";

export const ReactPart = <P extends object>(component: ComponentType<P>, props: P) => {
  const element = rememberElementRef();
  const react = remember(() => ({ root: null as Root | null }));
  Element("div", { ref: element });
  SideEffect(() => {
    react.root ??= createRoot(element.current!);
    react.root.render(createElement(component, props));
  });
  DisposableEffect(true, () => () => react.root?.unmount());
};
```

It gets no context from the React components further up. Styles of the page do not reach it inside a part, so this is for a page that is yours already.

## Moving a React app over piece by piece

The app works all the time, and every step can go online.

1. **Start with a screen that few others need**, such as settings or a page with help. Move the whole screen, and show it with `Composable` where the old component was. Small parts such as buttons come last or never: a page of many tiny parts has two of everything.
2. **Then the screens that people use most**, one at a time. For something inside that has no counterpart yet, such as an editor, `ReactPart` keeps the old component for now.
3. **The frame around them goes last**: the header, the menu, and the routes. Then `createApp()` takes over, and the screens become files in `src/pages`.

**The address has one owner.** Until the last step that is the router of React. Give a screen what it needs from the address as props, and a function to go elsewhere, such as `onOpen: (id) => navigate(`/orders/${id}`)`. A `Link()` in a part loads the page anew.

**The session needs nothing** when it is a cookie, because both sides send the same requests. A token that is only in memory goes into a file that both import.

**Data has one owner too.** Leave it where it is and pass it on, until most readers have moved. Then move it into a file with state, and let the rest of React read that:

```text src/use-state-value.ts
import { snapshotFlow } from "compose-typescript";
import { useEffect, useState } from "react";

/** useStateValue(() => cart.count.value) */
export function useStateValue<T>(read: () => T): T {
  const [value, setValue] = useState(read);
  useEffect(() => {
    const controller = new AbortController();
    const follow = async () => {
      for await (const next of snapshotFlow(read, controller.signal)) setValue(() => next);
    };
    void follow();
    return () => controller.abort();
  }, []);
  return value;
}
```

**You are finished** when no file in `src` imports `react`. Take `react`, `react-dom`, their plugin, and the three helpers on this page out, and see in the [report of the build](/docs/rendering#see-what-a-page-downloads) what a page downloads now. Until then people download both, so do not stop halfway.

[Coming from React](/docs/react) has the same screen in both, and what each idea is called here.

## Options

::components
