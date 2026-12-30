/** Tells when the page is being compiled: while it loads, while hot reload puts in new code, and on the way to another page. */
import { withObserver, type Observer, type Source } from "../../runtime/state.ts";

/** An update is often over before anybody could see it. */
const AT_LEAST_MS = 400;

export const watchPageWork = (onChange: (isWorking: boolean) => void): void => {
  const reasons = new Set<string>();
  let since = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const set = (reason: string, isWorking: boolean): void => {
    if (isWorking) {
      clearTimeout(timer);
      if (!reasons.size) since = performance.now();
      reasons.add(reason);
      onChange(true);
    } else if (reasons.delete(reason) && !reasons.size) {
      timer = setTimeout(() => onChange(false), Math.max(0, AT_LEAST_MS - (performance.now() - since)));
    }
  };

  /** The dev server compiles a page when somebody goes there for the first time. */
  const watchRouter = async (): Promise<void> => {
    const router = (await import("../panel/page-view.ts")).findRouter();
    if (!router) return;
    const observer: Observer = { deps: new Set<Source>(), notify: () => queueMicrotask(read) };
    const read = (): void => set("navigation", withObserver(observer, () => router.isNavigating.value));
    read();
  };
  const loaded = (): void => {
    set("load", false);
    void watchRouter();
  };
  if (document.readyState === "complete") loaded();
  else {
    set("load", true);
    addEventListener("load", loaded, { once: true });
  }

  if (import.meta.hot) {
    import.meta.hot.on("vite:beforeUpdate", () => set("update", true));
    import.meta.hot.on("vite:afterUpdate", () => set("update", false));
    import.meta.hot.on("vite:beforeFullReload", () => set("reload", true));
    // Vite covers the page and says what is wrong.
    import.meta.hot.on("vite:error", () => {
      set("update", false);
      set("reload", false);
    });
  }
};
