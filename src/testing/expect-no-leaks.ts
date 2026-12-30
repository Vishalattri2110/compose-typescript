import { viewModelsOnPage } from "../dev/findings/kept-objects.ts";
import { LEFT_ADVICE, findLeftWork, leftWords, stackOf } from "../dev/findings/left-work.ts";
import { watchStartedWork, type StartedWork, type StartedWorkWatch } from "../dev/findings/started-work.ts";
import { flushSync, type Content } from "../runtime/composer.ts";
import type { ViewModel } from "../viewmodel/view-model.ts";
import { renderWithRouter, type TestScreen } from "./render-with-router.ts";

export interface LeakOptions {
  /** Address of the page. */
  url?: string;
  /** How often it is opened and left. At least 3, because something that is started once for the whole app is no leak. */
  times?: number;
  /** What somebody does on the page before leaving it, such as opening a dialog. */
  use?: (screen: TestScreen) => unknown;
}

/** What is about to end gets this long. */
const PATIENCE_MS = 1000;
const LEAST = 3;

/** Node has a garbage collector that can be asked, also without a flag. Browsers do not. */
const findCollector = (): (() => void) | null => {
  const page = globalThis as { gc?: () => void; process?: { getBuiltinModule?: (name: string) => any } };
  if (page.gc) return page.gc;
  try {
    page.process!.getBuiltinModule!("node:v8").setFlagsFromString("--expose-gc");
    return page.process!.getBuiltinModule!("node:vm").runInNewContext("gc") as () => void;
  } catch {
    return null;
  }
};
/** What was read from a WeakRef stays until the task is over. */
const nextTask = (): Promise<void> => new Promise((done) => setTimeout(done, 5));

const FRAMEWORK = new URL("..", import.meta.url).pathname;
/** The first line that is not one of the framework. */
const lineOf = (work: StartedWork): string => {
  const line = stackOf(work).split("\n").find((each) => /:\d+:\d+/.test(each) && !each.includes(FRAMEWORK) && !/node:|\/node_modules\//.test(each));
  return line ? `\n  ${line.trim()}` : "";
};

const leftAfterwards = async (watch: StartedWorkWatch): Promise<ReturnType<typeof findLeftWork>["left"]> => {
  const until = performance.now() + PATIENCE_MS;
  const since = new WeakMap<StartedWork, number>();
  for (;;) {
    const { left } = findLeftWork(watch, since, performance.now(), 0, LEAST);
    const isUndecided = left.length > 0 || [...watch.all].some((work) => work.kind !== "listener" && watch.isOver(work));
    if (!isUndecided || performance.now() > until) return left;
    await nextTask();
  }
};

/**
 * Opens a page and leaves it several times, and fails when something of it goes on: timers, listeners on the window, requests, and
 * connections, with the line that started them. In Node, also when its ViewModels stay in memory.
 *
 *   await expectNoLeaks(() => ChatPage(), { url: "/chat" });
 *
 * It needs real timers and not those of vi.useFakeTimers().
 */
export const expectNoLeaks = async (content: Content, { url = "/", times = 5, use }: LeakOptions = {}): Promise<void> => {
  const watch = watchStartedWork();
  const viewModels: { name: string; object: WeakRef<ViewModel> }[] = [];
  const open = async (): Promise<void> => {
    const screen = renderWithRouter(content, { url });
    try {
      flushSync();
      await use?.(screen);
      flushSync();
      for (const { viewModel } of viewModelsOnPage()) viewModels.push({ name: viewModel.constructor.name, object: new WeakRef(viewModel) });
    } finally {
      screen.dispose();
    }
  };
  const problems: string[] = [];
  try {
    for (let i = 0; i < Math.max(LEAST, times); i++) await open();
    // Otherwise the page that was open last would count as the one on the screen.
    history.replaceState(null, "", url);
    for (const each of await leftAfterwards(watch)) problems.push(`${leftWords(each)} ${LEFT_ADVICE[each.latest.kind]}${lineOf(each.latest)}`);
  } finally {
    watch.stop();
  }
  const collect = viewModels.length ? findCollector() : null;
  if (collect) {
    for (let i = 0; i < 3; i++) {
      await nextTask();
      collect();
    }
    await nextTask();
    for (const name of new Set(viewModels.map((each) => each.name))) {
      const all = viewModels.filter((each) => each.name === name);
      const count = all.filter(({ object }) => object.deref()).length;
      // The last one can be held by whatever looked at it last.
      if (count >= Math.min(LEAST, all.length)) problems.push(`${count} of ${all.length} ${name} are still in memory. Something outside of the page refers to them, such as a list, or a listener that was never removed.`);
    }
  }
  if (problems.length) throw new Error(`Something stays behind when this page is left:\n\n${problems.join("\n\n")}`);
};
