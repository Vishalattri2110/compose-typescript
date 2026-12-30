import { joinLocale } from "../i18n/locale.ts";
import type { ShareCard } from "../router/page.ts";
import { renderingOf, type MatchedRoute } from "../router/routes.ts";
import { downloadPage } from "../router/page-code.ts";
import { withBase } from "../router/urls.ts";
import { RequestValues } from "../router/request-values.ts";
import { RequestCookies } from "./cookies.ts";
import type { AppParts, AroundRequest } from "./create-app.ts";
import { signatureOf } from "./share-image-address.ts";
import type { ServerParts } from "./server-app.ts";
import type { BuiltFiles } from "./template.ts";

/** How long a card is kept. After that a change of the page shows. */
const KEPT_MS = 3_600_000;
/** One that could not be drawn is not tried again at once. */
const FAILED_MS = 60_000;
const MOST_KEPT = 100;
const MOST_BYTES = 30_000_000;
/** Drawing keeps the server busy for a moment, so there is an end to it, whatever addresses are asked for. */
const MOST_WAITING = 8;
const MOST_A_MINUTE = 60;

interface Kept { until: number; picture: Promise<Uint8Array | null>; bytes: number }
type Drawer = (match: MatchedRoute, load: (signal: AbortSignal) => Promise<unknown>, readFile: ReadFile) => Promise<Uint8Array | null>;

type ReadFile = (address: string) => Promise<Uint8Array>;

class Busy extends Error {}

/** Draws one after the other, keeps the last ones, and refuses more than a server can take. */
export const createCardStore = (now: () => number = Date.now) => {
  const kept = new Map<string, Kept>();
  let last: Promise<unknown> = Promise.resolve();
  let waiting = 0;
  let started: number[] = [];

  const forget = () => {
    let bytes = [...kept.values()].reduce((sum, one) => sum + one.bytes, 0);
    for (const [path, one] of kept) {
      if (kept.size <= MOST_KEPT && bytes <= MOST_BYTES) return;
      kept.delete(path);
      bytes -= one.bytes;
    }
  };
  return (path: string, draw: () => Promise<Uint8Array | null>): Promise<Uint8Array | null> => {
    const before = kept.get(path);
    if (before && before.until > now()) {
      // The one that was asked for last is forgotten last.
      kept.delete(path);
      kept.set(path, before);
      return before.picture;
    }
    started = started.filter((at) => at > now() - 60_000);
    if (waiting >= MOST_WAITING || started.length >= MOST_A_MINUTE) return Promise.reject(new Busy());
    started.push(now());
    waiting++;
    const picture = last.then(draw).finally(() => waiting--);
    const entry: Kept = { until: now() + KEPT_MS, picture, bytes: 0 };
    kept.delete(path);
    kept.set(path, entry);
    last = picture.then((made) => {
      entry.bytes = made?.length ?? 0;
      if (!made) entry.until = now() + FAILED_MS;
      forget();
    }, () => { entry.until = now() + FAILED_MS; });
    return picture;
  };
};

/**
 * Answers for the card of a page that is made per request. Everybody gets the same one, so load() runs as for a visitor whom nobody knows: without
 * cookies, headers, and what comes after the "?".
 */
export const createShareImageAnswer = ({ site }: AppParts, { loadData }: ServerParts, i18n: AppParts["i18n"], draw: Drawer, readFromSite: ReadFile) => {
  const keep = createCardStore();
  const plain = (status: number, text: string, headers: Record<string, string> = {}) => new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", ...headers } });

  return async (request: Request, match: MatchedRoute, { shareKey: key, cardFiles }: BuiltFiles, onError: (error: unknown) => void, around?: AroundRequest): Promise<Response> => {
    const isDev = import.meta.env.DEV;
    if (request.method !== "GET" && request.method !== "HEAD") return plain(405, "Method not allowed", { Allow: "GET, HEAD" });
    const module = match.status === 200 && match.route ? await downloadPage(match.route) : null;
    const card = module?.shareImage as ShareCard | undefined;
    if (!card || !match.route || around?.thrown || (!isDev && renderingOf(match.route) !== "server")) return plain(404, "Not found");
    const path = joinLocale(match.path, match.locale, i18n);
    const url = new URL(request.url);
    if (!isDev && (!key || url.searchParams.get("v") !== (await signatureOf(path, key)))) return plain(404, "Not found");

    const readFile: ReadFile = async (address) => {
      const own = (await cardFiles?.())?.[address];
      return own ? Uint8Array.from(atob(own), (c) => c.charCodeAt(0)) : (around?.readFile ?? readFromSite)(address);
    };
    const make = () => draw(match, async (signal) => {
      const asked = new Request(new URL(withBase(path), site?.url ?? url.origin), { signal });
      const payload = await loadData(match, signal, renderingOf(match.route!) === "server"
        ? { request: asked, cookies: new RequestCookies(asked), response: { status: 200, headers: new Headers() }, get: around?.get ?? new RequestValues().get, clientAddress: null } : undefined);
      return payload.status === 200 && !payload.redirect ? { data: payload.data } : null;
    }, readFile);
    try {
      const picture = await (isDev ? make() : keep(path, make));
      if (!picture) return plain(404, "Not found");
      return new Response(request.method === "HEAD" ? null : (picture as BodyInit), {
        headers: { "Content-Type": "image/png", "Content-Length": String(picture.length), "Cache-Control": isDev ? "no-store" : "public, max-age=3600" },
      });
    } catch (error) {
      if (error instanceof Busy) return plain(503, "Too many share images at once", { "Retry-After": "60" });
      // While developing, whoever opens the address wants to know what is wrong.
      if (isDev) return plain(500, `${match.route.file}\n\n${(error as Error)?.message ?? error}`);
      onError(error);
      return site?.image ? new Response(null, { status: 302, headers: { Location: /^https?:/.test(site.image) ? site.image : withBase(site.image), "Cache-Control": "public, max-age=60" } }) : plain(404, "Not found");
    }
  };
};
