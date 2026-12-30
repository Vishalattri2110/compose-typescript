import { Window as TestWindow } from "happy-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFrameHistory, type FrameHistory } from "../src/dev/stage/frame-history.ts";

type PageWindow = Window & typeof globalThis;
const START = "http://localhost:5173/";
const windowAt = (url: string) => new TestWindow({ url }) as unknown as PageWindow;
/** What a router writes into an entry. */
const entry = (position: number) => ({ entry: { id: `e${position}`, position } });

let outside: PageWindow;
let page: PageWindow;
let history: FrameHistory;
let heard: unknown[];
const onAddress = vi.fn();
/** The back button: the browser changes the address and the state first, and then tells. */
const goTo = (url: string, state: unknown) => {
  outside.history.replaceState(state, "", url);
  outside.dispatchEvent(new outside.PopStateEvent("popstate", { state }));
};
const pathOf = (at: PageWindow) => at.location.href.slice(START.length - 1);

beforeEach(() => {
  onAddress.mockClear();
  outside = windowAt(START);
  outside.history.replaceState({ ...entry(0), scroll: 40 }, "", START);
  page = windowAt(START);
  history = createFrameHistory({ outside, onAddress });
  history.takeMain(page);
  heard = [];
  page.addEventListener("popstate", ({ state }) => heard.push(state));
});

describe("the history of a page in its frame", () => {
  it("begins with what the entry of the tab has, as after a reload", () => {
    expect(page.history.state).toEqual({ ...entry(0), scroll: 40 });
    expect([page.parent === page, page.frameElement]).toEqual([true, null]);
  });

  it("is the one of the tab", () => {
    const before = outside.history.length;
    page.history.pushState(entry(1), "", "/about?x=1");
    expect([pathOf(outside), pathOf(page), outside.history.state, page.history.state]).toEqual(["/about?x=1", "/about?x=1", entry(1), entry(1)]);
    expect([outside.history.length, page.history.length]).toEqual([before + 1, before + 1]);
    page.history.replaceState({ ...entry(1), scroll: 7 }, "");
    expect([pathOf(outside), outside.history.state]).toEqual(["/about?x=1", { ...entry(1), scroll: 7 }]);
    expect(onAddress).toHaveBeenLastCalledWith(`${START}about?x=1`);
  });

  it("hears of the back button once, with its own state", () => {
    page.history.pushState(entry(1), "", "/about");
    goTo("/", entry(0));
    expect([heard, pathOf(page), page.history.state]).toEqual([[entry(0)], "/", entry(0)]);
  });

  it("goes back in the tab, not in the frame", () => {
    const [go, back] = [vi.spyOn(outside.history, "go").mockImplementation(() => {}), vi.spyOn(outside.history, "back").mockImplementation(() => {})];
    page.history.go(-2);
    page.history.back();
    expect([go.mock.calls, back.mock.calls.length]).toEqual([[[-2]], 1]);
  });

  it("brings the address along when the browser itself made the entry, such as for an #anchor", () => {
    page.location.hash = "part";
    page.dispatchEvent(new page.HashChangeEvent("hashchange"));
    expect(pathOf(outside)).toBe("/#part");
  });

  it("follows another document, and keeps what that one wrote down itself", () => {
    const next = windowAt(`${START}plain`);
    next.history.replaceState({ own: true }, "");
    history.takeMain(next);
    expect([pathOf(outside), outside.history.state]).toEqual(["/plain", { own: true }]);
  });
});

describe("a page in another size next to it", () => {
  it("follows, and sends all of them where one goes", () => {
    const side = windowAt(START);
    history.takeSide(side);
    side.history.replaceState(entry(0), "", START);
    const seen: string[] = [];
    side.addEventListener("popstate", () => seen.push(pathOf(side)));
    side.history.pushState(entry(5), "", "/form");
    // Its own state stays its own: the ids in it lead to values that were saved.
    expect([pathOf(outside), pathOf(page), outside.history.state]).toEqual(["/form", "/form", null]);
    history.show(side, `${START}form`, null);
    expect([seen, pathOf(side)]).toEqual([["/form"], "/form"]);
  });
});
