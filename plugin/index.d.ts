import type { Plugin } from "vite";

export interface PwaIcon {
  /** Path in the public folder. */
  src: string;
  /** Read from the file for PNG and SVG, e.g. "512x512". */
  sizes?: string;
  /** "maskable": Android may cut it into any shape, so keep the picture in the middle 80%. */
  purpose?: "any" | "maskable" | "monochrome";
}
export type CacheStrategy = "network-first" | "cache-first" | "stale-while-revalidate" | "never";
export interface CacheRule {
  strategy: CacheStrategy;
  /** The oldest make room. Defaults to 50. */
  maxEntries?: number;
  /** Defaults to 7 days. */
  maxAgeSeconds?: number;
  /** For network-first: use the stored answer after this long. Defaults to 5. */
  timeoutSeconds?: number;
  /**
   * Also keep answers marked `private` or `no-store`, or asked for with an Authorization header. They stay on the disk
   * of the device, so call clearStoredData() from "compose-typescript/pwa" when someone signs out.
   */
  personal?: boolean;
}

/** Makes the app installable, with a service worker that starts it without a connection. */
export interface PwaOptions {
  name: string;
  /** Under the icon; about 12 characters fit. */
  shortName?: string;
  description?: string;
  lang?: string;
  dir?: "ltr" | "rtl" | "auto";
  /** Identity of the installed app. Changing it makes a new app. Defaults to "/". */
  id?: string;
  /** Defaults to "/". */
  startUrl?: string;
  display?: "standalone" | "fullscreen" | "minimal-ui" | "browser";
  orientation?: "any" | "natural" | "portrait" | "landscape";
  categories?: string[];
  /** Color of the bars around the app. Defaults to the surface color of the theme. */
  themeColor?: string;
  themeColorDark?: string;
  /** Behind the icon while the app starts. Defaults to the background of the theme. */
  backgroundColor?: string;
  /** From the public folder. Best: a PNG of 192, one of 512, and a maskable one of 512. */
  icons?: (string | PwaIcon)[];
  screenshots?: (PwaIcon & { label?: string; formFactor?: "wide" | "narrow" })[];
  /** Shown after pressing the icon for long. */
  shortcuts?: { name: string; url: string; shortName?: string; description?: string; icons?: (string | PwaIcon)[] }[];
  /** Lets other apps share to this one: opens `page` with the shared values in the query, under the names given here. */
  shareTarget?: { page: string; title?: string; text?: string; url?: string };
  /** Small one-color picture for push messages in the status bar on Android. */
  badge?: string;

  /** Path of an exported page that is shown without a connection, e.g. "/offline". Apps rendered in the browser start anyway. */
  offline?: string;
  /** More files to have ready from the start, e.g. ["/fonts/*.woff2"]. */
  precache?: string[];
  /**
   * What else to store, by address. A `*` stands for one part, `**` for everything below. The first match counts.
   * Without a rule nothing from an API is kept, and no page made per request.
   */
  rules?: Record<string, CacheStrategy | CacheRule>;
  /**
   * Changes to these paths that find no connection are sent later, in the same order, with an Idempotency-Key header.
   * The page gets status 202 and no body. Call clearStoredData() when someone signs out.
   */
  queue?: { paths: string[]; methods?: string[]; maxAgeSeconds?: number };

  /** A worker file of your own that calls installWorker() from "compose-typescript/pwa/worker", e.g. "/src/worker.ts". */
  worker?: string;
  /** Also run the worker in the dev server, without storing files, to try push messages. */
  dev?: boolean;
  /** Takes the service worker away again from everyone who has it. Leave it on for as long as they may come back. */
  remove?: boolean;
}

export interface PictureToMake {
  /** Bytes of the original. */
  content: Uint8Array;
  /** Its path on this computer. */
  file: string;
  /** Has to come out exactly. It is never more than the original has. */
  width: number;
  /** What the proportions of the original make of it. */
  height: number;
  /** "jpeg" and "png" are for browsers without the new formats, and only asked for when the original is too large for them. */
  format: "avif" | "webp" | "jpeg" | "png";
}
export interface PictureOptions {
  /** Makes one picture. picturesForBuild() of the package compose-typescript-pictures gives one, or write your own. What it makes is kept for the next build. */
  encode: (picture: PictureToMake) => Uint8Array | Promise<Uint8Array>;
  /** Those above the width of the original are left out. Defaults to 480, 800, 1200, 1600, and 2400. */
  widths?: number[];
  /** The first one that a browser knows is used. Defaults to "avif" and "webp". */
  formats?: ("avif" | "webp")[];
}

export interface ComposeTsOptions {
  /** Module that calls createApp(). Defaults to "/src/main.ts". */
  entry?: string;
  /** Module that calls createServer(), with API routes and middleware. Used when the file is there. Defaults to "/src/server.ts". */
  server?: string;
  /** Write the HTML of the site, and the request handler, on `vite build`. Defaults to true. */
  prerender?: boolean;
  pwa?: PwaOptions;
  /** Keep Log.v and Log.d in builds, for example for testers. Defaults to false. */
  debugLogs?: boolean;
  /**
   * The developer panel on every page of the dev server: Alt+Shift+C, or the small handle at the edge. Builds never have it.
   * Defaults to true.
   */
  devPanel?: boolean;
  /**
   * After a build, says what each page downloads and which part brings the most, compared with the report before. All of it is in
   * `dist-report.json`. Defaults to false.
   */
  bundleReport?: boolean;
  /**
   * For a site with a server part on a host that runs functions. The build also writes `.vercel/output`, `.netlify/v1/functions`, or
   * `dist-server/wrangler.json`. Not needed for a program of your own, and not when every page is exported.
   */
  deployTo?: "vercel" | "netlify" | "cloudflare";
  /** Smaller pictures for `import hills from "./hills.jpg?picture"`, made by `vite build`. Without it, such an import has the size of the file. */
  pictures?: PictureOptions;
}
declare const composeTs: (options?: ComposeTsOptions) => Plugin[];
export default composeTs;
