import { earlyEvents } from "../host/early-events.ts";
import type { Early } from "./early.ts";

/** A line that stands still must not keep the page from starting. */
const LIMIT_MS = 3000;

/** May say yes too often, but never no to somebody who has changed something. */
const isTouched = (container: Element): boolean =>
  // An <option> has no type, and what is written into the value of a checkbox is not what people change.
  [...container.querySelectorAll<any>("input,textarea,option")].some((el) =>
    el.selected !== el.defaultSelected || el.checked !== el.defaultChecked || (el.type && !/^(checkbox|radio)$/.test(el.type) && el.value !== el.defaultValue));

/** Whether somebody was faster than the code of the page. Asked right before it is taken over, and mostly the answer is no. */
export const hasEarly = (container: Element): boolean => earlyEvents().length > 0 || isTouched(container);

/** null when the code for it does not arrive. Then the page starts without. */
export const loadEarly = async (container: Element): Promise<Early | null> => {
  const code = await Promise.race([import("./early.ts"), new Promise<null>((done) => setTimeout(done, LIMIT_MS, null))]).catch(() => null);
  // It looks at the page only now, because typing goes on in the meantime.
  return code?.lookAtEarly(container) ?? null;
};

/** After "back" and "reload", Chrome puts back what fields had once it has read the page to its end. That can be after the page was taken over. */
export const watchForReturned = (container: Element): void => {
  const [visit] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
  if (document.readyState !== "complete" && visit?.type !== "navigate") addEventListener("pageshow", () => {
    if (isTouched(container)) import("./early.ts").then(({ lookAtEarly }) => lookAtEarly(container).input.lookAgain(), () => {});
  }, { once: true });
};
