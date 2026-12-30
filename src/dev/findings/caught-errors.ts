import { onErrorReport } from "../../runtime/error-report.ts";
import { createErrorLog, isForeign, type CaughtError } from "../error-log.ts";
import { askServer } from "../panel/source-places.ts";
import { SERVER_FAILED, whenServerFailed } from "../server-failure.ts";
import type { FindingStore } from "./finding-store.ts";
import { loopOf } from "./endless-loops.ts";
import { describeLoop } from "./loop-words.ts";

/** Puts every error of the page among the findings, also those that an ErrorBoundary handled. Returns a function that forgets them. */
export const collectErrors = (findings: FindingStore): (() => void) => {
  const log = createErrorLog();
  let next = 0;
  /** By message and stack, so that the same error again changes its number and makes no new line. */
  let ids = new WeakMap<object, string>();

  const add = async (caught: CaughtError): Promise<void> => {
    const entry = log.add(caught);
    if (!entry) return;
    const id = ids.get(entry) ?? `error:${next++}`;
    ids.set(entry, id);
    const [message] = entry.message.split("\n");
    const words = (text: string): string => `${entry.name === "Error" ? "" : `${entry.name}: `}${text}${entry.count > 1 ? ` (${entry.count} times)` : ""}`;
    // At once, because the number at the button must not wait for the server.
    findings.put({ id, kind: "error", cost: 0, words: words(message), place: null });
    if (entry.message === SERVER_FAILED) return; // its stack leads to the start of the app, where nothing is wrong
    const loop = loopOf(entry.message);
    const more = loop ? await describeLoop(loop.steps) : { words: "", place: (await askServer({ stacks: [entry.stack] }))?.stacks[0] ?? null };
    if (ids.get(entry) !== id) return; // forgotten in the meantime
    findings.put({ id, kind: "error", cost: 0, words: words(loop && more.words ? `${loop.start}${more.words}` : message), place: more.place });
  };

  onErrorReport((report) => void add(report));
  // One task later, because the framework may report the same error, and it knows more.
  const later = (error: unknown): void => {
    if (error != null && !isForeign(error)) setTimeout(() => void add({ error, during: "other", composables: [], isHandled: false }));
  };
  addEventListener("error", (event) => later(event.error));
  addEventListener("unhandledrejection", (event) => later(event.reason));
  // The app says the same when it starts, but on a page without anything on it there is no app.
  whenServerFailed((error) => setTimeout(() => {
    if (!findings.all.some(({ kind, words }) => kind === "error" && words.startsWith(error.message))) void add({ error, during: "load", composables: [], isHandled: false });
  }, 1000));

  return () => {
    log.clear();
    ids = new WeakMap();
  };
};
