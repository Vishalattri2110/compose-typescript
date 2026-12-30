---
title: Share images
description: Draw the picture that others see when they share a link, from a composable, while building or on the server.
---
A link in a chat or a network shows a picture. Without one, all of your links look the same. `shareCard()` draws it from a composable, with your theme, and without a browser.

## A card for a page

```ts src/pages/blog/[slug].ts
import { Arrangement, Column, Modifier, type LoadContext, type PageProps } from "compose-typescript";
import { shareCard } from "compose-typescript/share-image";
import { Text } from "compose-typescript/ui";
import { articleOf } from "../../data/articles.ts";

export const load = ({ params }: LoadContext) => articleOf(params.slug);
export const meta = ({ data }: PageProps<typeof load>) => ({ title: data.title });

export const shareImage = shareCard<typeof load>(({ data }) => {
  const modifier = Modifier.fillMaxSize().padding(80);
  Column({ modifier, verticalArrangement: Arrangement.SpaceBetween }, () => {
    Text(data.title, { modifier: Modifier.css({ "font-size": "72px" }) });
    Text(data.author);
  });
});

const ArticlePage = ({ data }: PageProps<typeof load>) => {
  Text(data.title, { as: "h1" });
};
export default ArticlePage;
```

It also needs the address of your site, because other websites only take a full one: `createApp({ site: { name: "Hulu", url: "https://example.com" } })`.

- The card is 1200 × 630, which every network shows. It gets the data of `load()`, like the page.
- `og:image`, its size, and the large card of X are in the head. The title of the page describes the picture for people who do not see it. A page without a card keeps `image` of its `meta`, or that of the site.
- Nothing of it gets into the browser.

## Look at it

While developing, add `/share-image.png` to the address of a page, such as `http://localhost:5173/blog/first-steps/share-image.png`. When something cannot be drawn, it says what.

## When it is drawn

| `rendering` of the page | The card |
|---|---|
| `"export"` | the build writes a PNG for each page, about 0.2 seconds each |
| `"server"` | the server draws it when somebody asks, and keeps it for an hour |
| `"browser"` | is an error. Use `image` in `meta()` |

A server draws a card for somebody without cookies, so nobody's name gets into a picture that everybody sees. `load()` does not see what comes after the `?` either.

Nobody can make the server draw by thinking of addresses: each has a signature that only your server can make. It also draws one at a time and no more than 60 in a minute, and keeps the last 100. The signature is new with every build. Set `SHARE_IMAGE_KEY` to a long secret text while building, and older addresses go on working.

It works on your own server, Vercel, Netlify, and Cloudflare. The free plan of Cloudflare gives too little time for it.

## Fonts

It uses the font files of your theme. Text in `system-ui` or `sans-serif` has no file, because that is a font of the device, so it is drawn with Roboto, for languages with Latin letters. Pass a font for any other:

```ts
import { shareCard } from "compose-typescript/share-image";
import georgian from "../fonts/noto-georgian.woff2?inline";
import { TitleCard } from "../title-card.ts";

export const shareImage = shareCard(() => TitleCard("გამარჯობა"), {
  fonts: [{ family: "sans-serif", data: georgian }],
});
```

| Option | What it does | Default |
|---|---|---|
| `width`, `height` | the size in pixels, up to 4096 | 1200, 630 |
| `mode` | `"light"` or `"dark"` | `"light"` |
| `fonts` | font files besides those of the theme: TTF, WOFF, or WOFF2 | |
| `style` | another theme than that of the app | |

For a picture outside of a page, `renderShareImage(() => Card(), { readFile })` gives the bytes.

## What it cannot do

It knows the part of CSS that cards need. For everything else, the build names the page and what is wrong, leaves out that one picture, and goes on:

```text
  A SHARE IMAGE IS MISSING. The build goes on without:
    /blog/party: "🎉" cannot be drawn, because emoji are not possible yet (on <span> with "We made it 🎉").
```

- **Emoji, and scripts whose letters change with their neighbors:** Arabic, the scripts of India, Thai, and others. Hebrew neither, because it goes from right to left.
- **Filters, blend modes, turned and scaled elements, dashed borders, and letters filled with a gradient.** Moving a thing with `offset` works.
- **WebP, AVIF, and SVG files.** Use PNG or JPEG, or `Icon` for a drawing.
- **Ligatures.** "fi" is drawn as two letters, without a warning, and a browser may break a long line at another word.
