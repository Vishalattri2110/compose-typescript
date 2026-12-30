/** Lets the developer tools see what the server part of a page does, and change it on purpose. Dev only: a build has nothing of it. */
import type { PagePayload } from "../router/page.ts";

/** In the browser. */
export interface DataObserver {
  /** Asks the dev server for the data of a page. */
  ask(url: string, init: RequestInit): Promise<Response>;
  /** The payload of a page as it came, before a composable sees it. */
  received(payload: PagePayload | null, text: string): void;
}
let dataObserver: DataObserver | null = null;
export const observeData = (observer: DataObserver | null): void => {
  dataObserver = observer;
};
export const askForData = (url: string, init: RequestInit): Promise<Response> => dataObserver?.ask(url, init) ?? fetch(url, init);
export const readPayload = (text: string): PagePayload | null => {
  const payload = JSON.parse(text) as PagePayload | null;
  dataObserver?.received(payload, text);
  return payload;
};

/** On the server. `work` is load(), loadLayout(), or an action. `file` is the name of the page in `pages`. */
export type LoadObserver = <T>(what: { name: string; file: string | null }, work: () => T | Promise<T>) => T | Promise<T>;
let loadObserver: LoadObserver | null = null;
export const observeLoads = (observer: LoadObserver | null): void => {
  loadObserver = observer;
};
export const watchLoad: LoadObserver = (what, work) => (loadObserver ? loadObserver(what, work) : work());
