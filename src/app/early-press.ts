import { earlyEvents, forgetEarlyEvents } from "../host/early-events.ts";

/**
 * After this long people have given up and look at something else, and a menu that opens then is a surprise. Slow phones on a slow line
 * need between one and two seconds. It is also less than the five seconds in which browsers still count a press as the reason for
 * copying, a file dialog, or full screen.
 */
const LIMIT_MS = 3000;

/** The browser does something with these by itself, before any code is there. */
const NATIVE = "a[href],summary,label,input,select,textarea,option,video,audio,[contenteditable]";
const isWorking = (button: HTMLButtonElement): boolean => (button.type !== "button" && button.form !== null) || button.matches("[popovertarget],[commandfor]");

/** Not covered, not off, and not scrolled away. A press from the keyboard has no place, so there the focus counts. */
const isStillThere = (el: Element, press: Event): boolean => {
  if (!el.isConnected || el.closest(":disabled,[aria-disabled=true],[inert]")) return false;
  const { detail, clientX, clientY } = press as MouseEvent;
  if (press.type === "click" && detail) return el.contains(document.elementFromPoint(clientX, clientY));
  const { top, bottom, height } = el.getBoundingClientRect();
  return height > 0 && bottom > 0 && top < innerHeight && el.contains(document.activeElement);
};

/** Of whoever presses again and again because nothing happens, one press counts. After anything else, the person is somewhere else already. */
export const repeatEarlyPress = (container: Element): void => {
  const press = earlyEvents().at(-1);
  forgetEarlyEvents();
  if (!press || performance.now() - press.timeStamp > LIMIT_MS || !(press.target instanceof Element) || !container.contains(press.target)) return;
  const { target } = press;
  if (press.type === "submit") {
    const form = target as HTMLFormElement;
    const { submitter } = press as SubmitEvent;
    form.requestSubmit(submitter?.isConnected ? submitter : null);
    return;
  }
  const { key } = press as KeyboardEvent;
  if (press.defaultPrevented || !(press.type === "click" || (press.type === "keydown" && (key === "Enter" || key === " ")))) return;
  const pressed = target.closest<HTMLElement>(`button,${NATIVE}`);
  // The browser turns a key on a button into a click, which comes after it.
  if (pressed && (pressed.localName !== "button" || press.type === "keydown" || isWorking(pressed as HTMLButtonElement))) return;
  if (!isStillThere(pressed ?? target, press)) return;
  // Safari gives no focus to a button that is pressed, and what opens gives it back to where it was.
  if (pressed && document.activeElement === document.body) pressed.focus({ preventScroll: true });
  // All that is known about the press is in the event, so it can describe the new one.
  target.dispatchEvent(new (press.constructor as typeof MouseEvent)(press.type, press as MouseEvent));
};
