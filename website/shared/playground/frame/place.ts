import type { Place } from "../messages.ts";

/** The address that the code of the visitor has here. */
export const PROGRAM = "#program";
let address = "";
export const setProgramAddress = (url: string): void => { address = url; };

/** Where in the program an error comes from: the first line of its stack that is not in the framework. */
export const placeOf = (error: unknown): Place => {
  const stack = typeof error === "object" && error !== null ? String((error as Error).stack ?? "") : "";
  const at = address ? stack.indexOf(`${address}:`) : -1;
  const [, line, column] = (at >= 0 && /^:(\d+):(\d+)/.exec(stack.slice(at + address.length))) || [];
  return line ? { line: Number(line), column: Number(column) } : {};
};
/** The line that is running now. */
export const placeOfCall = (): Place => placeOf(new Error());
