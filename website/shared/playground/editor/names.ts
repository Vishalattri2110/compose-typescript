import type { FrameworkFiles } from "../files.ts";

/** Everything the editor can offer. `null` instead of a call is for composables that return a value. In a call, "$" is a place to write. */
export interface CompletionNames {
  composables: [name: string, from: string, call: string | null, doc: string][];
  modifiers: [name: string, signature: string, doc: string][];
}
export interface Names extends CompletionNames {
  modules: FrameworkFiles["modules"];
  /** What is behind the "." of `Colors` and other objects, by module. */
  members: Record<string, Record<string, string[]>>;
}
