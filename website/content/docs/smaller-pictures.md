---
title: Smaller pictures
description: Make WebP and AVIF while building, on a server, or in the browser, with one package and no native code.
---
`compose-typescript-pictures` makes pictures smaller. It is a package of its own, so whoever does not need it installs nothing. It has 1.5 MB and no other packages.

```bash
npm install compose-typescript-pictures
```

## While building

Give it to the plugin, and every [import with `?picture`](/docs/rendering#pictures) gets smaller sizes in AVIF and WebP.

```ts vite.config.ts
import composeTs from "compose-typescript/vite";
import { picturesForBuild } from "compose-typescript-pictures/vite";
import { defineConfig } from "vite";

export default defineConfig({ plugins: [composeTs({ pictures: picturesForBuild() })] });
```

`widths` and `formats` are those of the plugin. `quality` goes from 1 to 100, for all formats or for each: `{ avif: 60, webp: 80 }`, which is the default and looks about the same in both. What was made is kept, so the next build is fast.

## Pictures of people

A photo from a phone has 3 to 12 MB, and a page needs a small part of that. Write down once what you need. Both sides use the same object.

```ts src/pictures.ts
import type { UploadPictureOptions } from "compose-typescript/image";

export const avatar: UploadPictureOptions = { widths: [96, 480], quality: 80 };
```

In the browser, `picturesForUpload()` makes the files and gives you what to send:

```ts src/pages/profile.ts
import { picturesForUpload } from "compose-typescript/image";
import { avatar } from "../pictures.ts";

export const sendPhoto = async (photo: File, signal: AbortSignal) => {
  const { files } = await picturesForUpload(photo, avatar, { signal });
  const form = new FormData();
  for (const file of files) form.append("photo", file);
  await fetch("/api/avatar", { method: "POST", body: form, signal });
};
```

On the server, `receive()` takes them. It gives the same pictures, whether the browser has made them or sent the original:

```ts src/api/avatar.ts
import { createPictures, PictureError } from "compose-typescript-pictures";
import { apiRoute } from "compose-typescript/server";
import { avatar } from "../pictures.ts";
import { savePicture } from "../server/storage.ts";

const pictures = createPictures();

export default apiRoute({
  post: async ({ readForm, response, signal }) => {
    const form = await readForm();
    const files = form.getAll("photo").filter((one) => one instanceof File);
    try {
      const made = await pictures.receive(files, avatar, { signal });
      for (const { width, bytes } of made) await savePicture(`${width}.webp`, bytes);
    } catch (error) {
      if (!(error instanceof PictureError)) throw error;
      response.status = error.kind === "busy" ? 503 : 422;
      return { error: error.kind };
    }
  },
}, { maxBytes: 20_000_000 });
```

> Nobody has to use your page to send something. So `receive()` believes nothing: it looks at the bytes and not at the name, unpacks every file, checks the sizes, checks that all of them show the same picture, and cuts off whatever is not the picture, such as the place where it was taken.

`make(file, options)` is for a picture that is on the server already. It can also write AVIF, JPEG, and PNG.

## Browser or server

`encodeOn` in the options decides:

| `encodeOn` | What happens |
|---|---|
| `"auto"`, the default | the browser tries. When it cannot do it, or takes more than 10 seconds, it sends the original |
| `"browser"` | only the browser. A failure is an error |
| `"server"` | the original is always sent |

In the browser it saves upload and work for the server: a photo of 12 megapixels is ready in about 0.3 seconds on a fast computer, and 0.2 MB go out. Chrome writes WebP by itself. Safari does not, and fetches an encoder of 120 kB from the package, only when somebody has chosen a picture. Without the package, Safari sends the original.

## Where it runs

| | Threads | Notes |
|---|---|---|
| Your own server with Node or Bun | yes | `dist-server` has everything it needs |
| Vercel, Netlify | yes | a function takes no more than about 4.5 MB, so leave `encodeOn` at `"auto"` |
| Cloudflare | no | works with `deployTo: "cloudflare"`. A Worker has 128 MB, so set `maxPixels: 3_000_000`, and let the browser make smaller ones of larger photos. The time of the free plan is too short |

With threads, the server answers others while it works. Without them, one picture is made after the other.

The host decides about the time too. AVIF takes about four times as long as WebP, so on a function prefer WebP for pictures that somebody waits for.

## Limits

`createPictures()` takes them. They are for files of strangers:

| Option | What it does | Default |
|---|---|---|
| `maxBytes` | of a file | 20 MB |
| `maxPixels` | of a picture. One pixel takes 4 bytes once it is unpacked, however small the file is | 40 million |
| `timeoutMillis` | for one picture, waiting included | 30 s |
| `maxMemory` | of one encoder or decoder | 1 GB, and 100 MB on Cloudflare |
| `atOnce` | pictures at the same time | 2 |
| `maxWaiting` | pictures that wait. More are refused with `"busy"` | 20 |
| `threads` | for all of them | one less than the computer has cores |

A `PictureError` has a `kind` for your answer: `"type"`, `"broken"`, `"size"`, `"time"`, `"memory"`, or `"busy"`.

## What it cannot do

- **Read AVIF, HEIC, GIF, or pictures that move.** They are an error with the kind `"type"`. Photos of an iPhone mostly arrive as JPEG, because the phone turns them into that for a website.
- **Be as fast as `sharp`.** For WebP it takes two to three times as long, and for AVIF and WebP together one and a half to two times. The pictures are as good at the same size. If your build has thousands of photos, [use `sharp`](/docs/rendering#smaller-ones-made-by-the-build).
- **Give the numbers of `sharp` for AVIF.** The same `quality` makes another size there. For drawings and text the difference is large.
- **Keep the colors of a JPEG for printing.** CMYK becomes RGB without its profile, so the colors are only close.
