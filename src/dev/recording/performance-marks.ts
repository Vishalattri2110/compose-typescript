/**
 * Puts the names of composables into the Performance panel of the browser, next to what the browser did at that time. Chrome shows
 * them in a track of their own, other browsers among the user timings.
 */
import type { Group } from "../../runtime/composer.ts";
import { nameOf } from "../panel/composables.ts";
import { watchRuntime } from "../runtime-watch.ts";

/** What is shorter is not visible there, and each mark takes time itself. */
const LEAST_MS = 0.05;

let stop: (() => void) | null = null;
export const showInPerformancePanel = (isOn: boolean): void => {
  if (!isOn) {
    stop?.();
    stop = null;
    return;
  }
  const open: { g: Group; since: number; isAgain: boolean }[] = [];
  stop ??= watchRuntime({
    started(g) { open.push({ g, since: performance.now(), isAgain: g.composed }); },
    ended(g) {
      const last = open.at(-1);
      if (last?.g !== g) return void (open.length = 0);
      open.pop();
      const end = performance.now();
      if (end - last.since < LEAST_MS) return;
      const name = nameOf(g);
      performance.measure(name, {
        start: last.since, end,
        detail: { devtools: { dataType: "track-entry", track: "Composables", trackGroup: "compose-typescript", color: last.isAgain ? "secondary" : "primary", tooltipText: `${name} ${last.isAgain ? "ran again" : "came onto the page"}` } },
      });
      // The browser has written it down by now. Kept here, they would fill the memory.
      performance.clearMeasures(name);
    },
  });
};
