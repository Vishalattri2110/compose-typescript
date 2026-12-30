import type { CreateEngine } from "../state/engine-contract.ts";

let loaded: CreateEngine | null = null;
let loading: Promise<CreateEngine> | null = null;
/** The engine when it is there already, such as for the second editor of a visit. */
export const loadedEngine = (): CreateEngine | null => loaded;
/** A page with an editor downloads it when the editor is shown. All others never do, and neither does a server. */
export const loadEngine = (): Promise<CreateEngine> => loading ??= import.meta.env.SSR ? new Promise(() => {}) : import("../engine/index.ts").then(({ createEngine }) => (loaded = createEngine), (error) => {
  loading = null;
  throw error;
});
/** Downloads the code of the editor ahead of time, such as when somebody points at the button that opens it. Never fails: showing the editor tries again. */
export const preloadEditor = (): Promise<void> => loadEngine().then(() => {}, () => {});
