import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPanel, type DevPanel } from "../src/dev/panel/panel.ts";
import { keepLines } from "../src/dev/panel/kept-lines.ts";
import { readSaved, save } from "../src/dev/panel/saved.ts";
import { LINK, STAGE, type PageSide, type StageLink } from "../src/dev/stage/link.ts";
import { createRuler } from "../src/dev/stage/ruler.ts";
import { stretchesOf } from "../src/dev/stage/sizes.ts";

const marked = window as unknown as Record<symbol, unknown>;
let panel: DevPanel;
let headers: Record<string, string> = {};
const wait = (ms = 30) => new Promise((resolve) => setTimeout(resolve, ms));
const find = (selector: string) => panel.root.querySelector<HTMLElement>(selector)!;
const start = () => (panel = createPanel({ lines: keepLines(), onOpenChange: () => {} }));

/** The stage, as far as the panel knows it. In a browser it is another document. */
const createStage = (isMain: boolean) => {
  let page: PageSide | null = null;
  const link: StageLink = {
    window, isMain, setOpen: vi.fn(), leaveRoom: vi.fn(), setTheme: vi.fn(), update: vi.fn(), toggle: vi.fn(),
    connect(element, side) {
      page = side;
      document.documentElement.append(element);
    },
  };
  marked[LINK] = link;
  return { link, page: () => page! };
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  headers = {};
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => (String(url).includes("__compose-typescript") ? Response.json({ files: {}, calls: [], definitions: [], stacks: [], locals: [] }) : new Response("", { headers })));
  vi.spyOn(location, "reload").mockImplementation(() => {});
});
afterEach(() => {
  panel.close();
  delete marked[LINK];
  delete marked[STAGE];
  document.body.replaceChildren();
  for (const each of document.querySelectorAll("compose-typescript-panel, compose-typescript-marks")) each.remove();
  document.documentElement.removeAttribute("dir");
  vi.restoreAllMocks();
});

describe("opening the panel", () => {
  it("gives the page a frame, for which it has to load again", async () => {
    marked[STAGE] = true;
    start().toggle({ takeFocus: true });
    await wait();
    expect(location.reload).toHaveBeenCalledOnce();
    expect(readSaved()).toMatchObject({ isOpen: true, isBeside: true });
  });

  it("lies over a page that forbids frames, and says why", async () => {
    marked[STAGE] = true;
    headers = { "x-frame-options": "DENY" };
    start().toggle({ takeFocus: false });
    await wait();
    expect(location.reload).not.toHaveBeenCalled();
    expect(find(".lies-over").textContent).toContain("X-Frame-Options");
    expect(readSaved()).toMatchObject({ isOpen: true, isBeside: false });
  });

  it("does not close a dialog, and gives the page a frame when it is asked to", () => {
    marked[STAGE] = true;
    document.body.appendChild(document.createElement("dialog")).setAttribute("open", "");
    start().toggle({ takeFocus: false });
    expect(find(".lies-over").textContent).toContain("dialog");
    expect(location.reload).not.toHaveBeenCalled();
    find(".lies-over button").click();
    expect(location.reload).toHaveBeenCalledOnce();
  });

  it("leaves the page alone when somebody chose that", async () => {
    marked[STAGE] = true;
    save({ isOver: true });
    start().toggle({ takeFocus: false });
    await wait();
    expect(location.reload).not.toHaveBeenCalled();
    expect(find(".lies-over").hidden).toBe(true);
  });
});

describe("the panel around a page in a frame", () => {
  it("leaves room for the page, and draws on the page in the page", () => {
    const { link, page } = createStage(true);
    start().openTab("page");
    expect(link.setOpen).toHaveBeenLastCalledWith(true);
    expect(link.leaveRoom).toHaveBeenCalledWith({ right: expect.any(Number) });
    expect(document.querySelector("compose-typescript-marks")).not.toBeNull();
    expect(panel.root.querySelector(".marks")).toBeNull();
    // They are in the bar above the page.
    expect(find("#view-page").textContent).not.toContain("Try out");
    expect(page().switches().map(({ id }) => id)).toEqual(expect.arrayContaining(["colors", "text", "direction"]));
    page().switches().find(({ id }) => id === "direction")!.change("rtl");
    expect([document.documentElement.dir, readSaved().page]).toEqual(["rtl", { isRightToLeft: true }]);
    page().switches().find(({ id }) => id === "direction")!.change("");
    panel.close();
    expect(link.setOpen).toHaveBeenLastCalledWith(false);
    expect(location.reload).not.toHaveBeenCalled();
  });

  it("opens at a tab by name, and leaves it when there is none of that name", () => {
    createStage(true);
    start().openTab("log");
    expect(find("[aria-selected=true]").textContent).toBe("Log");
    panel.openTab("nothing");
    expect(find("[aria-selected=true]").textContent).toBe("Log");
  });

  it("is not there for a page in another size, which follows the switches", () => {
    const { link } = createStage(false);
    save({ isOpen: true, page: { isRightToLeft: true } });
    start().restore();
    expect(document.querySelector("compose-typescript-panel")).toBeNull();
    expect(document.documentElement.dir).toBe("rtl");
    save({ page: {} });
    dispatchEvent(new StorageEvent("storage", { key: "compose-typescript:panel" }));
    expect(document.documentElement.hasAttribute("dir")).toBe(false);
    panel.toggle({ takeFocus: true });
    expect(link.toggle).toHaveBeenCalledOnce();
  });
});

describe("the ruler", () => {
  it("has the width below and at every breakpoint, and is one stop for the Tab key", () => {
    const chosen: number[] = [];
    const ruler = createRuler((width) => chosen.push(width));
    document.body.append(ruler.element);
    ruler.update(stretchesOf([{ name: "sm", query: "(min-width:40rem)" }, { name: "md", query: "(min-width:48rem)" }], 16), 700);
    const buttons = [...ruler.element.querySelectorAll("button")];
    expect(buttons.map((each) => each.textContent)).toEqual(["639", "640", "767", "768"]);
    expect(ruler.element.querySelector("[aria-current]")!.getAttribute("aria-label")).toBe("sm");
    buttons[0].focus();
    buttons[0].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    expect(document.activeElement).toBe(buttons[1]);
    expect(buttons.filter(({ tabIndex }) => tabIndex === 0)).toEqual([buttons[1]]);
    buttons[1].click();
    expect(chosen).toEqual([640]);
  });
});
