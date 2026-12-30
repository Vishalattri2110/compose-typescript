---
title: Rendering and code size
description: A page can be made once, for every request, or in the browser. And how to keep downloads small.
---
## Three ways

Every page can choose with one line. The default is `"export"`.

| `rendering` | The HTML is made | Good for |
|---|---|---|
| `"export"` | once, while building | pages that are the same for everyone |
| `"server"` | for every request | pages that depend on the visitor, or change all the time |
| `"browser"` | on the device | tools and pages behind a sign-in that nobody searches for |

```ts src/pages/dashboard.ts
import { redirect, type PageProps, type ServerLoadContext } from "compose-typescript";
import { Text } from "compose-typescript/ui";
import { dashboardOf } from "../data/dashboard.ts";

export const rendering = "server";

export const load = async ({ cookies, signal }: ServerLoadContext) => {
  const session = cookies.get("session");
  if (!session) return redirect("/sign-in");
  return dashboardOf(session, signal);
};

const DashboardPage = ({ data }: PageProps<typeof load>) => {
  Text(`Good day, ${data.name}`, { as: "h1" });
};
export default DashboardPage;
```

Write the value as a plain text. The plugin reads it from the source, without running the file.

### Before the code is there

On a slow line people see the page a second or two before its code has arrived. What they type or choose in that time stays: the component hears about it as soon as the page has come to life, and can refuse it as always. Of the buttons they press, the last press is done then, unless more than three seconds have passed, or they have scrolled away or typed since.

- Links, and forms with an action of the page, work right away, because the browser does that alone. Any other `Form` waits for the code.
- The repeated press comes from a script. Browsers may refuse it what needs a real one, such as a passkey, so handle that refusal in your code.
- After "back" and "reload" a browser may fill in what a field had. A text is taken over, unless the state has a value of its own from the address or from storage. A choice is not, because `onCheckedChange` may do something. For that there is [`rememberSaveable`](/docs/state).

## Pages per request

On a `"server"` page, `load()` also gets the `request`, its `cookies`, and the `response`, whose status and headers you can set.

Code that runs before every request, and answers in JSON, are in [API routes and middleware](/docs/server). A page can also take [forms](/docs/forms#sent-to-the-page-itself), which then work without JavaScript.

The answer is not stored by shared caches unless you say so: `export const cacheControl = "public, s-maxage=60"`. A page that sets a cookie is never stored by them.

> The server is one program for all visitors. A variable at the top of a file is shared by everyone, so keep personal data in `load()` and in `remember`.

With `export const streaming = true` the layout and a `Placeholder()` are sent first, and the page follows in the same answer. The status is then always 200, because it has been sent before `load()` is done. The page needs JavaScript to appear.

`vite build` writes two folders. `dist` is public. `dist-server` is the program, and it must not be public.

```bash
PORT=3000 ORIGIN=https://example.com node dist-server/server.mjs
```

This serves both, with Node or Bun. Behind a proxy, add `TRUST_PROXY=1`, see [Limits](/docs/server#limits). For a host that runs functions, `dist-server/handler.mjs` exports a `handler` that takes a `Request` and gives a `Response`. Serve `dist` as files and send everything else there.

## On Vercel, Netlify, or Cloudflare

These hosts run functions instead of a program of yours. Say which one it is, and the build writes what it expects:

```ts vite.config.ts
import composeTs from "compose-typescript/vite";
import { defineConfig } from "vite";

export default defineConfig({ plugins: [composeTs({ deployTo: "vercel" })] });
```

| `deployTo` | The build also writes | Then |
|---|---|---|
| `"vercel"` | `.vercel/output` | Vercel takes it by itself, or run `vercel deploy --prebuilt` |
| `"netlify"` | `.netlify/v1/functions` | set `publish = "dist"` in `netlify.toml` |
| `"cloudflare"` | `dist-server/wrangler.json` | `wrangler deploy --config dist-server/wrangler.json` |

Ignore `.vercel` and `.netlify` in git. A site whose pages are all exported does not need this: publish `dist`.

> Functions start and stop all the time, and several run next to each other. What a file keeps in memory, such as the counts of `createRateLimiter`, is not shared and does not stay. Cloudflare has no files on a disk either.

## An app in the browser

`createApp({ rendering: "browser" })` writes one empty `index.html` for all addresses, and every page renders on the device. The host has to answer every address with that file. There is no `load()` here, because there is no server to run it; load data in a [ViewModel](/docs/architecture).

Search engines and people without JavaScript see an empty page. Choose this for apps that need a sign-in anyway.

## One file per page

The glob decides how the code is split.

```ts
createApp({ pages: import.meta.glob("./pages/**/*.ts") }); // the code of a page is downloaded when it is opened
createApp({ pages: import.meta.glob("./pages/**/*.ts", { eager: true }) }); // everything at once
```

The first form suits almost every site. The HTML names the files that its page needs, so the browser fetches them together with the start file and not after it.

After a new version is online, an open tab may ask for files that are gone. The framework notices that and loads the page once from the new version.

## Heavy parts

A player or a picker can have a file of its own. The code is downloaded when the part is first shown.

```ts
const VideoPost = lazyComposable(() => import("./video-post.ts"), {
  placeholder: () => Skeleton({ height: 240 }),
});

const Post = (post: { text: string; video?: string }) => {
  Text(post.text, { as: "p" });
  if (post.video) VideoPost({ src: post.video });
};
```

Put `lazyComposable()` at the top level of a file, and write the path as a plain text. On exported pages the part is in the HTML like everything else. Give the placeholder the size of the real thing, so that nothing jumps when people move between pages.

Import a file of your own there, not a whole entry such as `compose-typescript/video`. An entry that is imported this way brings everything that it exports. Every live example on this site is such a part.

## What you pay for

Only what you import is in the download. The small project from [Getting started](/docs/getting-started) has a start file of about 20 KB when compressed. Video, audio, images, dates, files, devices, permissions, and the network have imports of their own.

### See what a page downloads

`bundleReport` measures every page after a build, and names what brings the most.

```ts vite.config.ts
import composeTs from "compose-typescript/vite";
import { defineConfig } from "vite";

export default defineConfig({ plugins: [composeTs({ bundleReport: true })] });
```

```text
What a page downloads, compressed
                HTML    JS, CSS   together
  /products   5.4 kB   164.4 kB   169.9 kB  +3.1 kB
  /settings   5.4 kB    91.5 kB    96.9 kB

In every page: 80.6 kB
    10.8 kB  compose-typescript style
     6.8 kB  compose-typescript basic/overlay

Only in /products, the heaviest: 83.8 kB
    13.6 kB  compose-typescript basic/data-table
     4.8 kB  src/pages/products.ts
```

- The numbers are those of the finished files, compressed with gzip, that a page needs to show itself. Pictures and fonts are not in them, and neither is the code of other pages that is fetched ahead for the links on the page.
- `+3.1 kB` is the difference to the report before. All of it is in `dist-report.json`, next to `dist`.
- A file is compressed as a whole. The parts in it share its size by how much of the code is theirs.
- Of a page with several addresses, the report has the heaviest one.

A part that only some visitors need is a good one for `lazyComposable()`.

## Pictures

Pictures are often the largest part of a page. Put one next to your code, and add `?picture` to its import:

```ts src/pages/index.ts
import { Image } from "compose-typescript";
import hills from "../pictures/hills.jpg?picture";

const HomePage = () => {
  Image({ ...hills, contentDescription: "Hills in the morning", sizes: "(min-width: 832px) 800px, 100vw" });
};
export default HomePage;
```

`hills` has the address and the size of the file, read while building. So the browser keeps the room free, and nothing jumps when the picture arrives. This works for JPEG, PNG, WebP, AVIF, GIF, and SVG files. An import without `?picture` gives only the address, as before.

### Smaller ones, made by the build

Give the plugin an encoder, and the same import also has smaller sizes and newer formats. The easiest is [our own package](/docs/smaller-pictures), which has 1.5 MB. `sharp` is faster and larger. This uses it, after `npm install --save-dev sharp`:

```ts vite.config.ts
import composeTs from "compose-typescript/vite";
import sharp from "sharp";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [composeTs({
    pictures: {
      encode: ({ content, width, format }) => sharp(content).rotate().resize({ width }).toFormat(format).toBuffer(),
    },
  })],
});
```

| Option | What it does | Default |
|---|---|---|
| `encode` | makes one picture. It gets `content`, `file`, `width`, `height`, and `format`, and gives back the bytes | |
| `widths` | the sizes to make. Those above the width of the original are left out | 480, 800, 1200, 1600, 2400 |
| `formats` | the browser takes the first one that it knows | `"avif"`, `"webp"` |

- `sizes` says how wide the picture is on the page. The browser needs it to choose, and without it takes one as wide as the window or the original.
- What was made stays in `node_modules/.compose-typescript/pictures`, so only the first build takes long. Keep that folder between the runs of your CI. When you change something that `encode` only reads, such as a number in another file, delete the folder.
- GIF and SVG files and moving pictures stay as they are. The dev server always shows the original.
- Keep `.rotate()`: photos of phones often lie on their side, and the new file no longer says so.

### Hints

After a build, the terminal names pictures on exported pages that are far larger than they are shown, and mistakes in `srcSet`:

```text
/ and 3 more: assets/hills-BxZ9jXc2.jpg has 4.2 MB and is 6000 × 4000, but no more than 800 wide on the page. 1600 is enough, also for sharp screens.
```

It knows the width on the page from `width`. Pictures from other websites, and those on pages made per request or in the browser, are not looked at.
