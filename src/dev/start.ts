/** The error overlay of the dev server. Only plugin/error-overlay.js loads this, so builds never contain it. */
import { onErrorReport } from "../runtime/error-report.ts";
import { fetchDetails } from "./error-details.ts";
import { createErrorLog, isForeign, type CaughtError, type LoggedError } from "./error-log.ts";
import { loopOf } from "./findings/endless-loops.ts";
import { describeLoop } from "./findings/loop-words.ts";
import { isPretendedFailure } from "./network/pretend.ts";
import { createErrorOverlay, type ShownError } from "./overlay.ts";
import { whenServerFailed } from "./server-failure.ts";

const log = createErrorLog();
const overlay = createErrorOverlay();
const shown = new Map<LoggedError, ShownError>();
/** Something is missing from the page, and an update does not bring it back. What a boundary replaced comes back by itself. */
let isBroken = false;
/** The page misses what load() should have given. Only code on the server can repair that. */
let isWithoutData = false;
/** The page is about to go away. What still fails on the way is of no interest. */
let isLeaving = false;
/** Goes up with every update, so that an answer about the code before it is not shown anymore. */
let version = 0;

// Every composable adds several lines to a stack, and Chrome keeps 10. The line in the app would often be missing.
const stacks = Error as { stackTraceLimit?: number };
if ((stacks.stackTraceLimit ?? 100) < 100) stacks.stackTraceLimit = 100;

const IMPORT_FAILED = /dynamically imported module|Importing a module script failed/i;
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** With the lines in its message, and the stack of whoever changed the state: that of the runtime leads nowhere. */
const withLoop = async (entry: LoggedError): Promise<LoggedError> => {
  const loop = loopOf(entry.message);
  if (!loop?.steps.length) return entry;
  const { words } = await describeLoop(loop.steps);
  return { ...entry, message: `${loop.start}${words}`, stack: loop.steps[0].writtenAt };
};

const show = async (caught: CaughtError): Promise<void> => {
  if (isLeaving) return;
  const entry = log.add(caught);
  if (!entry || isPretendedFailure(entry.message)) return;
  if (entry.during === "load" || (entry.during === "compose" && !entry.isHandled)) isBroken = true;
  if (entry.during === "load") isWithoutData = true;
  const startedAt = version;
  // A module with a syntax error cannot be imported either, and Vite says more about that. Its message may come later.
  if (IMPORT_FAILED.test(entry.message)) await wait(500);
  if (document.querySelector("vite-error-overlay")) return;
  const details = shown.get(entry) ?? { ...(await fetchDetails(await withLoop(entry))), count: 1 };
  if (startedAt !== version || isLeaving) return;
  details.count = entry.count;
  shown.set(entry, details);
  overlay.show(details);
};

const clear = () => {
  version++;
  log.clear();
  shown.clear();
  overlay.clear();
};
const reload = () => {
  isLeaving = true;
  location.reload();
};

onErrorReport((report) => void show(report));

const showUncaught = (error: unknown) => {
  if (isForeign(error)) return;
  // One task later, because the framework may report the same error, and it knows more.
  setTimeout(() => void show({ error, during: "other", composables: [], isHandled: false }));
};
addEventListener("error", (event) => {
  // Without an error it is a notice of the browser, or comes from a script of another website.
  if (event.error != null) showUncaught(event.error);
});
addEventListener("unhandledrejection", (event) => showUncaught(event.reason));

const isEmptyPage = () => !document.getElementById("app")?.childElementCount;

whenServerFailed((error) => void show({ error, during: "load", composables: [], isHandled: !isEmptyPage() }));

if (import.meta.hot) {
  import.meta.hot.on("vite:beforeUpdate", ({ updates }) => {
    if (!updates.some(({ type }) => type === "js-update")) return;
    if (isBroken || (shown.size > 0 && isEmptyPage())) return reload();
    clear();
  });
  // Vite covers the page with an error of its own.
  import.meta.hot.on("vite:error", clear);
  import.meta.hot.on("compose-typescript:server-code", () => {
    if (isWithoutData) reload();
  });
}
