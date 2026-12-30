import { propsOf } from "../host/dom.ts";
import { EarlyInput } from "./early-input.ts";
import { repeatEarlyPress } from "./early-press.ts";

/** Takes care of people who were faster than the code of the page. A file of its own, which only they download. */
export const lookAtEarly = (container: Element) => ({ input: new EarlyInput(container, propsOf), repeatPress: () => repeatEarlyPress(container) });
export type Early = ReturnType<typeof lookAtEarly>;
