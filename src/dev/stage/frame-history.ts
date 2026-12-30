/**
 * The history of the tab stays the one of the page. pushState() in the frame makes an entry of the window around it, with the state and
 * the address of the page, so the address bar, back, forward, a reload, and a bookmark are what they would be without a frame. Going back
 * is told to the page as the browser would do it. What the browser does in the frame by itself, such as following an #anchor or opening
 * another document, gets an entry from the browser, and only the address has to follow.
 */
type PageWindow = Window & typeof globalThis;

interface FrameHistoryOptions {
  outside: PageWindow;
  /** The address of the page is another one. */
  onAddress(href: string): void;
}
export interface FrameHistory {
  /** Before the page has run any code of its own. */
  takeMain(page: PageWindow): void;
  /** A page next to it. It follows the main one, and where it wants to go, all go. */
  takeSide(page: PageWindow): void;
  /** Shows an address in a page that is there already. */
  show(page: PageWindow, href: string, state: unknown): void;
  /** A new entry for all pages. */
  go(href: string): void;
}

/** Only on this page object, and before anything of the page has read it. */
const replaceMembers = (target: object, members: Record<string, PropertyDescriptor>): void => {
  for (const [name, descriptor] of Object.entries(members)) {
    try {
      Object.defineProperty(target, name, { configurable: true, ...descriptor });
    } catch {
      // A browser that does not allow it: the page then sees that it is in a frame.
    }
  }
};
/** What asks for `parent` wants to know whether another website shows this page. `top` cannot be replaced. */
const hideFrame = (page: PageWindow): void =>
  replaceMembers(page, { parent: { get: () => page }, frameElement: { get: () => null } });

export const createFrameHistory = ({ outside, onAddress }: FrameHistoryOptions): FrameHistory => {
  const { history, location } = outside;
  let main: PageWindow | null = null;
  /** replaceState() of the browser, by page. */
  const replaceIn = new WeakMap<PageWindow, History["replaceState"]>();
  /** The page hears of a step that comes from here, and does not have to tell it back. */
  let isTelling = false;
  /** Where the person went while the page was still on its way elsewhere. */
  let expected: { href: string; state: unknown } | null = null;

  const follow = (page: PageWindow): void => {
    if (page !== main || isTelling) return;
    history.replaceState(page.history.state, "", page.location.href);
    onAddress(page.location.href);
  };

  const show: FrameHistory["show"] = (page, href, state) => {
    const replace = replaceIn.get(page);
    // Without a router, only the browser can show another address. An address with an #anchor alone is none.
    const hasRouter = Boolean((page.history.state as { entry?: unknown } | null)?.entry);
    const [before, after] = [new URL(page.location.href), new URL(href)];
    if (!replace || (!hasRouter && before.pathname + before.search !== after.pathname + after.search)) return page.location.replace(href);
    isTelling = true;
    try {
      replace(state, "", href);
      page.dispatchEvent(new page.PopStateEvent("popstate", { state }));
      if (before.hash !== after.hash) page.dispatchEvent(new page.HashChangeEvent("hashchange", { oldURL: before.href, newURL: href }));
    } finally {
      isTelling = false;
    }
  };

  outside.addEventListener("popstate", ({ state }) => {
    if (!main) return;
    expected = { href: location.href, state };
    show(main, location.href, state);
    onAddress(location.href);
    setTimeout(() => { expected = null; }, 1000);
  });

  const go = (href: string): void => {
    if (!main || href === location.href) return;
    history.pushState(null, "", href);
    show(main, href, null);
    onAddress(href);
  };

  return {
    show, go,
    takeMain(page) {
      const isFirst = !main;
      main = page;
      const own = page.history;
      const replace = own.replaceState.bind(own);
      replaceIn.set(page, replace);
      hideFrame(page);
      if (expected && expected.href !== page.location.href) return page.location.replace(expected.href);
      // After a reload of the tab, the page finds what it had written into its entry, such as where it was scrolled to.
      if (isFirst) replace(history.state, "", page.location.href);
      else follow(page);
      onAddress(page.location.href);
      const change = (kind: "pushState" | "replaceState"): History["pushState"] => (state, _title, url) => {
        replace(state, "", url); // the first, because it refuses what is not allowed
        history[kind](state, "", page.location.href);
        onAddress(page.location.href);
      };
      replaceMembers(own, {
        pushState: { value: change("pushState") }, replaceState: { value: change("replaceState") },
        go: { value: (by?: number) => (by ? history.go(by) : page.location.reload()) },
        back: { value: () => history.back() }, forward: { value: () => history.forward() }, length: { get: () => history.length },
      });
      for (const type of ["popstate", "hashchange"]) page.addEventListener(type, () => follow(page), { capture: true });
    },
    takeSide(page) {
      const own = page.history;
      replaceIn.set(page, own.replaceState.bind(own));
      hideFrame(page);
      replaceMembers(own, {
        pushState: { value: (_state: unknown, _title: string, url?: string | URL | null) => go(new URL(url ?? "", page.location.href).href) },
        go: { value: (by?: number) => (by ? history.go(by) : page.location.reload()) },
        back: { value: () => history.back() }, forward: { value: () => history.forward() },
      });
    },
  };
};
