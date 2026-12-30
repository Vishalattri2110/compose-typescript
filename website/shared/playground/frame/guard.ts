import type { Place } from "../messages.ts";
import { placeOfCall } from "./place.ts";

/** How long a program may work without giving the browser a chance to do something else. */
const LIMIT_MS = 2000;
const MESSAGE = "This ran for two seconds without a pause, so it was stopped. Look for a loop that never ends.";

/** `$guard()` is in every loop and function of the program, see compile/guards.ts. */
export const installGuard = (onStop: (message: string, place: Place) => void): void => {
  const { port1, port2 } = new MessageChannel();
  // The program may put something else in their place.
  const now = performance.now.bind(performance);
  let calls = 0;
  let startedAt = 0;
  let isStopped = false;
  // Comes when everything that is running now is done, promises among it.
  port1.onmessage = () => { startedAt = 0; };

  const guard = (): void => {
    // From here on nothing of the program runs, also not a loop that catches this error.
    if (isStopped) throw new Error(MESSAGE);
    if (!startedAt) {
      startedAt = now();
      port2.postMessage(null);
    }
    // Asking for the time takes longer than most loops.
    if (++calls & 15 || now() - startedAt < LIMIT_MS) return;
    isStopped = true;
    onStop(MESSAGE, placeOfCall());
    throw new Error(MESSAGE);
  };
  Object.defineProperty(globalThis, "$guard", { value: guard });
};
