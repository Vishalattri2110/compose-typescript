# Codecs

Wasm files that read and write pictures. They are built from the sources of others with small wrappers of ours, and have no JavaScript of their own.

| File | From | Version | Without packing | In the package |
|---|---|---|---|---|
| `webp-write.wasm` | libwebp | 1.6.0 | 312 kB | 312 kB, because browsers download it and servers pack it for them (95 kB) |
| `webp-read.wasm.br` | libwebp | 1.6.0 | 193 kB | 45 kB |
| `jpeg-read.wasm.br` | mozjpeg | 4.1.5 | 158 kB | 49 kB |
| `jpeg-write.wasm.br` | mozjpeg | 4.1.5 | 249 kB | 45 kB |
| `avif-write.wasm.br` | libavif 1.4.2 with libaom | 3.15.3 | 3573 kB | 867 kB |

`checksums.json` has the SHA-256 of each, unpacked and packed. PNG needs no codec: `core/shared/png.js` reads and writes it.

## Checking them

- `node pictures/scripts/checksums.mjs` says whether the files are the ones in the list. A test does the same.
- `npx vitest run tests/prepared-pictures.test.ts` sends files through them that were made to hang, crash, or fill the memory. It uses whatever is in this folder.

## Building them

`bash pictures/scripts/build-codecs.sh` with Emscripten 7.0.5 in the `PATH`, CMake, make, and Node. It downloads the sources into a temporary folder, checks them, and builds. Then `node pictures/scripts/checksums.mjs --take <that folder>` takes the result over. The same sources and the same compiler give the same bytes, so anybody can compare them. Nothing of this runs while somebody installs the package.

They were made on macOS with the archive of Emscripten for ARM that has the SHA-256 `a62346f3b926c82133d6ffea9c82b79532e6ba26de3c3a99bc61dbeb74e3dbbc`.

**A new version:** change the address and the sum in the script, build, take the files over, run the tests, write the versions here, and compare the licenses with `NOTICE`. Look at the security pages of [libwebp](https://chromium.googlesource.com/webm/libwebp), [libaom](https://aomedia.googlesource.com/aom), [libavif](https://github.com/AOMediaCodec/libavif/security), and [libjpeg-turbo](https://github.com/libjpeg-turbo/libjpeg-turbo/security) before every release. The readers matter most, because they get files of strangers.

## What a file has to have

`core/start-codec.js` starts them. Nothing else knows what is in them.

| Export | What it does |
|---|---|
| `take(size)`, `give(address)` | memory for what goes in, and back again |
| `read_picture(bytes, length, mostPixels)` | for a reader. RGBA, 8 bits, as it is stored: turning it and its color profile are not its business. It looks at the size before it takes memory for the pixels |
| `write_picture(rgba, width, height, quality)` | for a writer, with a quality from 1 to 100 |
| `data()`, `size()`, `width()`, `height()` | the result |

- `read_picture` and `write_picture` give 0, or a number for what went wrong. They may also stop with a trap. An instance that failed is never used again.
- **The memory is imported** (`-sIMPORTED_MEMORY`), at least 16 MB, and allowed to grow. Whoever starts it says how much there may be: 1 GB on a server, 2 GB in a build, 100 MB on Cloudflare, and 512 MB in a browser.
- No code is made from text, and there is one thread.
- WebP and AVIF use SIMD. Browsers have had it since Chrome 91, Firefox 89, and Safari 16.4. In an older one the encoder does not start, and `picturesForUpload()` sends the original. There is no second version without SIMD.
- A reader refuses moving pictures, damaged data that others would fill with gray, and a JPEG with more than 100 steps.

## Parts of Emscripten in them

musl (functions of C), compiler-rt (arithmetic), emmalloc (memory), and a few functions of Emscripten itself. Their licenses are in `NOTICE`.
