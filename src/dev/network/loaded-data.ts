/** What load() and loadLayout() gave to the pages of this tab, how large it is, and which part of it nobody has read. */
import type { DataObserver } from "../../app/load-observer.ts";
import type { PagePayload } from "../../router/page.ts";
import type { ActivePage } from "../../router/router.ts";
import type { FindingStore } from "../findings/finding-store.ts";
import { findRouter } from "../panel/page-view.ts";
import { readSaved } from "../panel/saved.ts";
import { askServer, type Place } from "../panel/source-places.ts";
import { withObserver } from "../../runtime/state.ts";
import { pretendedHere, pretendHeaders } from "./pretend.ts";
import { PRETENDED } from "./pretend-rules.ts";
import { partSizes, sizeOf, traceParts, type PartsTrace } from "./unread-parts.ts";

/** Characters. From here on it is worth to look, also while the panel is closed. */
const LARGE = 20_000;
/** Bytes that nobody read, for a finding. */
const WORTH_TELLING = 10_000;
/** By then a page has shown what it shows by itself. */
const SETTLED_MS = 3000;
/** A finding goes away again when somebody opens what needs the data. */
const AGAIN_MS = 5000;
const MAX_KEPT = 10;

export type DataName = "data" | "layout";
interface Kept {
  payload: PagePayload;
  text: string;
  /** Missing when nobody looked when it came. */
  traces: Partial<Record<DataName, PartsTrace>>;
  /** Worked out when somebody asks. */
  sizes: Partial<Record<DataName, { whole: number; parts: Map<string, number> } | null>>;
}
export interface DataPart {
  path: string;
  bytes: number;
  isUnread: boolean;
}
export interface LoadedPart {
  name: DataName;
  bytes: number;
  /** null: nobody looked when it came. */
  isTraced: boolean;
  /** The fields at the top, and whatever is unread below them. The largest first. */
  parts: DataPart[];
}
export interface LoadedData extends DataObserver {
  /** Of the page that is shown. */
  current(): { page: ActivePage; loaded: LoadedPart[] } | null;
  /** Called when a page has been there for a while. */
  tell(): Promise<void>;
  forget(): void;
}

const currentPage = (): ActivePage | null => {
  const router = findRouter();
  return router && withObserver(null, () => router.match);
};
const isLooking = (text: string): boolean => text.length >= LARGE || readSaved().isOpen;
const kilobytes = (bytes: number): string => `${(bytes / 1000).toFixed(bytes < 10_000 ? 1 : 0)} KB`;
export const sizeWords = (bytes: number): string => (bytes < 1000 ? `${bytes} bytes` : kilobytes(bytes));

/** From the text, because looking at the data itself would count as reading it. */
const sizesOf = ({ text }: Kept, name: DataName): NonNullable<Kept["sizes"][DataName]> | null => {
  const raw = (JSON.parse(text) as PagePayload)[name];
  return raw === undefined ? null : { whole: sizeOf(raw), parts: partSizes(raw) };
};
const isAtTop = (path: string): boolean => !/[.[]/.test(path.replace(/^(\[\])+\./, ""));

const describe = (kept: Kept, name: DataName): LoadedPart | null => {
  const sizes = (kept.sizes[name] ??= sizesOf(kept, name));
  if (!sizes) return null;
  const trace = kept.traces[name];
  const unread = new Set(trace?.unread());
  const parts = [...sizes.parts].filter(([path]) => isAtTop(path) || unread.has(path)).map(([path, bytes]) => ({ path, bytes, isUnread: unread.has(path) }));
  return { name, bytes: sizes.whole, isTraced: Boolean(trace), parts: parts.sort((a, b) => b.bytes - a.bytes) };
};

/** Where load() is written. The name in `pages` begins at the file that calls createApp(). */
const placeOfLoad = async (file: string): Promise<Place | null> => {
  const files = (await askServer({ files: true }))?.files ?? {};
  const end = file.replace(/^(\.{0,2}\/)+/, "/");
  const [key] = Object.entries(files).find(([, { file: whole, origin }]) => origin === "app" && whole.endsWith(end)) ?? [];
  return key ? ((await askServer({ definitions: [{ file: key, name: "load" }] }))?.definitions[0] ?? null) : null;
};

export const createLoadedData = (findings: FindingStore): LoadedData => {
  let kept: Kept[] = [];
  const told = new Set<string>();
  const find = ({ data, layout }: ActivePage): Kept | undefined =>
    kept.findLast(({ payload }) => payload.data === data && (data !== undefined || payload.layout === layout));

  const loaded: LoadedData = {
    async ask(url, init) {
      const page = new URL(url, location.href).searchParams.get("path") ?? "/";
      const pretended = pretendedHere(page);
      if (pretended?.result === "offline") throw new TypeError(`${PRETENDED}: there is no connection.`);
      return fetch(url, { ...init, headers: { ...(init.headers as Record<string, string> | undefined), ...pretendHeaders() } });
    },
    received(payload, text) {
      if (!payload || (payload.data === undefined && payload.layout === undefined)) return;
      const isTraced = isLooking(text);
      kept = [...kept.slice(1 - MAX_KEPT), { payload, text, traces: isTraced ? { data: traceParts(payload.data), layout: traceParts(payload.layout) } : {}, sizes: {} }];
      setTimeout(() => void loaded.tell(), SETTLED_MS);
    },
    current() {
      const page = currentPage();
      const own = page && find(page);
      if (!page || !own) return null;
      return { page, loaded: (["data", "layout"] as const).flatMap((name) => describe(own, name) ?? []) };
    },
    async tell() {
      const { page, loaded: all = [] } = loaded.current() ?? {};
      const file = page?.route?.file;
      const data = all.find(({ name }) => name === "data");
      if (!file || !data?.isTraced) return;
      const [id, name] = [`unread:${file}`, file.replace(/^\.?\//, "")];
      const unread = data.parts.filter(({ isUnread }) => isUnread);
      const bytes = unread.reduce((sum, part) => sum + part.bytes, 0);
      if (bytes < WORTH_TELLING) {
        // Somebody opened what needs it.
        if (told.delete(id)) findings.remove(id);
        return;
      }
      setTimeout(() => void loaded.tell(), AGAIN_MS);
      if (told.has(id)) return;
      told.add(id);
      const place = await placeOfLoad(file);
      if (!told.has(id)) return;
      findings.put({
        id, kind: "waste", cost: 0, place, words: `load() of ${name} puts ${sizeWords(data.bytes)} into the HTML, and ${sizeWords(bytes)} of it was probably never read: ${unread.slice(0, 3).map(({ path }) => path).join(", ")}${unread.length > 3 ? ", and more" : ""}.`,
        advice: "Leave out of load() what the page does not show, or fetch it when it is needed.",
      });
    },
    forget: () => told.clear(),
  };
  return loaded;
};
