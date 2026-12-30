/**
 * The developer tools, as far as every page of the dev server loads them: the button, the keys, the last lines of the log, and
 * what looks for mistakes. The menu and the panel are fetched when somebody opens them. Only plugin/dev-panel.js loads this, so
 * builds never contain it.
 */
import { createDevButton } from "../button/dev-button.ts";
import type { Menu } from "../button/menu.ts";
import { watchPageWork } from "../button/page-work.ts";
import { collectErrors } from "../findings/caught-errors.ts";
import { watchEndlessLoops } from "../findings/endless-loops.ts";
import { findings } from "../findings/finding-store.ts";
import { watchRepeatedWork } from "../findings/repeated-work.ts";
import { watchStartedWork } from "../findings/started-work.ts";
import { watchWastedRuns } from "../findings/wasted-runs.ts";
import { watchNetwork, withoutPretended } from "../network/watch-network.ts";
import { isSidePage } from "../stage/link.ts";
import { keepLines } from "./kept-lines.ts";
import { showInPerformancePanel } from "../recording/performance-marks.ts";
import type { DevPanel } from "./panel.ts";
import { readSaved } from "./saved.ts";
import { isShortcut } from "./shortcut.ts";

const lines = keepLines();
const forgetErrors = collectErrors(withoutPretended(findings));
watchEndlessLoops();
const repeated = watchRepeatedWork(findings);
const wasted = watchWastedRuns(findings);
// Before the app starts, or what it starts right away would not be known.
const work = watchStartedWork();
const network = watchNetwork(findings);
const forgets = [forgetErrors, repeated.forget, wasted.forget, network.forget, findings.clear];

/** The rest waits until the page is there, so that it comes no later because of it. A small page next to the main one is not looked at. */
const lookForMore = (): void => {
  import("../findings/look-for-more.ts").then(({ lookForMore }) => forgets.unshift(lookForMore(findings, work))).catch((error: unknown) => console.error("Some findings are missing.", error));
};
if (!isSidePage()) {
  if (document.readyState === "complete") setTimeout(lookForMore);
  else addEventListener("load", () => setTimeout(lookForMore), { once: true });
}

let loading: Promise<DevPanel> | null = null;
let isPanelOpen = false;
const load = (): Promise<DevPanel> =>
  (loading ??= import("./panel.ts").then(({ createPanel }) => createPanel({ lines, network, origin: work.origin, onOpenChange: (isOpen) => { isPanelOpen = isOpen; } })));
const failed = (error: unknown): void => console.error("The developer panel could not be opened.", error);
const run = (action: (panel: DevPanel) => void): void => {
  load().then(action).catch((error) => {
    loading = null;
    failed(error);
  });
};

let menu: Menu | null = null;
/** Pressed again before the menu was there. */
let isOpening = false;
const toggleMenu = async (root: HTMLElement, takeFocus: boolean): Promise<void> => {
  if (menu) return menu.close();
  if (isOpening) return;
  isOpening = true;
  try {
    const { openMenu } = await import("../button/menu.ts");
    button?.setOpen(true);
    menu = openMenu({
      findings, root, isPanelOpen: () => isPanelOpen,
      onPanel: () => run((panel) => panel.toggle({ takeFocus: takeFocus && !isPanelOpen })),
      onMore: () => run((panel) => panel.openTab("findings")),
      onMove: () => button?.moveOn(),
      onHide: () => button?.hide(),
      onClose({ isKeyboard }) {
        menu = null;
        button?.setOpen(false);
        if (isKeyboard) button?.focus();
      },
    }, { takeFocus });
  } catch (error) {
    failed(error);
  } finally {
    isOpening = false;
  }
};

/** The plugin writes it next to the address of this file. */
const start = document.querySelector<HTMLElement>("script[data-start][src*='@compose-typescript/dev-panel']")?.dataset.start ?? "";
/** Tests that drive a browser look for buttons, and click at places on the page. The keys still work there. */
const button = navigator.webdriver || isSidePage() ? null : createDevButton({ findings, start, onPress: ({ root, isKeyboard }) => void toggleMenu(root, isKeyboard) });
if (button) watchPageWork(button.setWorking);

// Before the page gets them, or a field that has the focus would take the letter.
addEventListener("keydown", (event) => {
  if (!isShortcut(event)) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  menu?.close();
  run((panel) => panel.toggle({ takeFocus: true }));
}, { capture: true });

if (import.meta.hot) {
  import.meta.hot.on("vite:beforeUpdate", ({ updates }) => {
    if (!updates.some(({ type }) => type === "js-update")) return;
    // What is still wrong with the new code shows up again.
    for (const forget of forgets) forget();
  });
  // While the panel is closed, only what may be a finding is worth a question.
  import.meta.hot.on("compose-typescript:network", ({ isWorthALook }: { isWorthALook: boolean }) => {
    if ((isWorthALook && !isSidePage()) || isPanelOpen) void network.server.ask();
  });
}

const { isOpen, page, isMarking } = readSaved();
if (isMarking) showInPerformancePanel(true);
if (isOpen || Object.keys(page).length) run((panel) => panel.restore());
