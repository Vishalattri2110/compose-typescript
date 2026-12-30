/**
 * The stage: the page runs in a frame, so it has a width of its own for media queries, `vw`, and `position: fixed`, and the developer panel
 * lies next to it. boot.ts makes it out of the document of the tab. The panel itself runs in the page, where the runtime is, and only its
 * elements are out here. So nothing that this file imports may import the runtime.
 *
 * Only the dev server loads this, so builds never contain it.
 */
import { button, el, refill } from "../panel/elements.ts";
import { readSaved, save, type StageSettings } from "../panel/saved.ts";
import { isShortcut } from "../panel/shortcut.ts";
import { dropDown } from "./drop-down.ts";
import { createEdge } from "./edge.ts";
import { createFrameHistory } from "./frame-history.ts";
import { watchLeaving } from "./leaving.ts";
import { LINK, STAGE, type PageSide, type StageLink } from "./link.ts";
import { createPageFrame, type PageFrame } from "./page-frame.ts";
import { createPhoneView } from "./phone-view.ts";
import { createRuler } from "./ruler.ts";
import { createSizeBar } from "./size-bar.ts";
import { DEVICES, deviceOf, fitInto, fitTogether, isHandheld, nextStep, stretchAt, stretchesOf, type ChosenSize, type Device, type Size, type Stretch } from "./sizes.ts";
import { STAGE_CSS } from "./stage-css.ts";
import { switchRows } from "./switch-rows.ts";

type PageWindow = Window & typeof globalThis;
/** Between the frame and what is around it, as in stage-css.ts. */
const [PADDING, GAP, CAPTION] = [12, 20, 44];
const SEVERAL: readonly Device[] = [DEVICES.Phone[1], DEVICES.Tablet[1], DEVICES.Desktop[1]];
/** A page that takes itself out of every frame would come back here at once, again and again. */
const TOO_OFTEN = { times: 4, withinMs: 8000 };
/** A page of the app has its panel by then. */
const PANEL_MS = 4000;
const STARTS = "compose-typescript:stage-starts";

/** Without a frame, and with the panel over the page. `why` is shown there. */
const giveUp = (why: string): void => {
  save({ isBeside: false, whyOver: why, refusedAt: location.pathname });
  sessionStorage.removeItem(STARTS);
  location.reload();
};
const startsTooOften = (): boolean => {
  const starts = (JSON.parse(sessionStorage.getItem(STARTS) ?? "[]") as number[]).filter((at) => Date.now() - at < TOO_OFTEN.withinMs);
  starts.push(Date.now());
  sessionStorage.setItem(STARTS, JSON.stringify(starts));
  return starts.length >= TOO_OFTEN.times;
};

const start = (): void => {
  const root = document.documentElement;
  let settings: StageSettings = readSaved().stage;
  let isOpen = true;
  let page: PageSide | null = null;
  let panel: HTMLElement | null = null;
  let stretches: Stretch[] = [];
  let shown = { width: 0, height: 0, zoom: 1 };
  /** Where the page was going when it was seen last. */
  let target: string | null = null;
  let isFirst = true;
  /** The documents that are connected with their link. */
  const entered = new WeakSet<Document>();
  let sides: { device: Device; at: PageFrame }[] = [];

  const change = (next: Partial<StageSettings>): void => {
    settings = { ...settings, ...next };
    save({ stage: settings });
    layOut();
  };
  const setSize = ({ width, height }: ChosenSize): void => change({ width, height, ...(width === null && { isSideBySide: false }) });

  // --- What is around the page
  const sizeBar = createSizeBar({
    onSize: setSize,
    onZoom: (zoom) => change({ zoom }),
    onSideBySide: (isSideBySide) => change({ isSideBySide, ...(isSideBySide && settings.width === null && { width: SEVERAL[0].width, height: SEVERAL[0].height }) }),
  });
  const setWidth = (width: number): void => setSize({ width, height: settings.height });
  const ruler = createRuler(setWidth);
  const looks = el("dl");
  let drawn = "";
  /** Only draws what is new, because it is asked often, and a list that is open would close. */
  const askPage = (): void => {
    if (!page) return;
    const [switches, breakpoints] = [page.switches(), page.breakpoints()];
    const now = JSON.stringify([switches, breakpoints]);
    if (now === drawn) return;
    drawn = now;
    refill(looks, ...switchRows(switches));
    stretches = stretchesOf(breakpoints, parseFloat(getComputedStyle(textSize).fontSize));
    layOut();
  };
  const look = dropDown("Look", el("div", {}, looks,
    el("p", {}, "Light and dark is the setting of the app and stays. The others last until this tab is closed. For reduced motion use the settings of the system, or in Chrome the Rendering tab.")), () => askPage());
  const phoneView = createPhoneView();
  const phone = dropDown("Real phone", phoneView.element, () => void phoneView.update(location.href));
  const bar = el("div", { class: "bar", role: "group", "aria-label": "Size and look of the page" }, ...sizeBar.elements, el("span", { class: "space" }), look.element, phone.element);
  const note = el("div", { class: "note", role: "status" });
  note.hidden = true;
  const hint = el("div", { class: "note" }, "Only the size is that of a device. The engine, the keyboard, and the safe areas are those of this browser.");

  const edge = createEdge({
    size: () => shown, onWidth: setWidth, nextStep: (width, by) => nextStep(stretches, width, by),
    onDragging: (isDragging) => stage.classList.toggle("dragging", isDragging),
  });
  const main = createPageFrame("Page", () => loaded());
  main.element.append(edge.element);
  const spots = el("div", { class: "spots" }, main.element);
  const floor = el("div", { class: "floor" }, spots);
  const stage = el("main", { class: "stage" }, bar, ruler.element, note, hint, floor);

  // --- Sizes
  const nameAt = (width: number): string => stretchAt(stretches, width)?.name ?? "";
  const captionOf = ({ width, height }: Size): string => `${[deviceOf({ width, height })?.name ?? "Own size", nameAt(width)].filter(Boolean).join(", ")}\n${width} × ${height}`;
  const layOut = (): void => {
    const isSeveral = isOpen && settings.isSideBySide;
    stage.classList.toggle("closed", !isOpen);
    stage.classList.toggle("several", isSeveral);
    hint.hidden = !isHandheld(settings);
    showSides(isSeveral ? SEVERAL.filter((device) => device !== deviceOf(settings)) : []);
    if (!isOpen) return;
    const free = { width: floor.clientWidth - 2 * PADDING, height: floor.clientHeight - 2 * PADDING - (isSeveral ? CAPTION : 0) };
    shown = fitInto(free, settings, settings.zoom);
    if (isSeveral) {
      const zoom = settings.zoom === "fit" ? fitTogether(free, [{ width: shown.width, height: settings.height ?? free.height }, ...sides.map(({ device }) => device)], GAP) : settings.zoom;
      shown = { width: shown.width, height: settings.height ?? Math.round(free.height / zoom), zoom };
      for (const { device, at } of sides) at.resize({ ...device, zoom }, captionOf(device));
    }
    main.resize(shown, captionOf(shown));
    edge.update(shown.width, nameAt(shown.width));
    ruler.update(stretches, shown.width);
    sizeBar.update({ chosen: settings, shown, zoom: settings.zoom, isSideBySide: isSeveral });
  };
  /** The frames that stay are not touched: one that is moved in the document loads again. */
  const showSides = (devices: readonly Device[]): void => {
    for (const { device, at } of sides) if (!devices.includes(device)) at.element.remove();
    sides = devices.map((device) => sides.find((side) => side.device === device) ?? (() => {
      const at = createPageFrame(`Page on ${device.name.toLowerCase()}`, () => {});
      spots.append(at.element);
      at.open(location.href);
      return { device, at };
    })());
    // Narrow ones first, whatever the order in the document is.
    for (const { device, at } of sides) at.element.style.order = String(device.width);
    main.element.style.order = String(settings.width ?? 0);
  };

  // --- The pages
  const history = createFrameHistory({
    outside: window,
    onAddress(href) {
      for (const { at } of sides) if (entered.has(at.page.document) && at.page.location.href !== href) history.show(at.page, href, null);
      phone.close();
    },
  });
  const link = (isMain: boolean): StageLink => ({
    window, isMain,
    connect(element, side) {
      panel?.remove();
      panel = element;
      root.append(element);
      page = side;
      note.hidden = true;
      drawn = "";
      askPage();
    },
    setOpen(next) {
      isOpen = next;
      layOut();
    },
    leaveRoom(room) {
      for (const side of ["left", "right", "bottom"] as const) stage.style.setProperty(`--${side}`, `${room[side] ?? 0}px`);
      layOut();
    },
    setTheme(theme) {
      if (theme) root.dataset.theme = theme;
      else delete root.dataset.theme;
    },
    update: askPage,
    toggle: () => page?.toggle(),
  });
  /** What the browser takes for 1rem in a media query. The page cannot change it. */
  const textSize = el("span");
  textSize.style.fontSize = "medium";

  /** The tab shows what the page would show in it. */
  const followHead = (from: Document): void => {
    if (from !== main.page.document) return;
    document.title = from.title;
    const icon = from.querySelector<HTMLLinkElement>("link[rel~='icon']");
    const own = document.querySelector<HTMLLinkElement>("link[rel~='icon']");
    if (icon?.href === own?.href) return;
    own?.remove();
    if (icon) document.head.append(Object.assign(document.createElement("link"), { rel: "icon", type: icon.type, href: icon.href }));
  };
  const enter = (at: PageWindow): void => {
    if (entered.has(at.document)) return;
    const isMain = at === main.page;
    if (!isMain && !sides.some((side) => side.at.page === at)) return;
    entered.add(at.document);
    (at as unknown as Record<symbol, StageLink>)[LINK] = link(isMain);
    if (!isMain) return history.takeSide(at);
    history.takeMain(at);
    watchLeaving(at, window, (href) => { target = href; });
    const from = at.document;
    const watch = (): void => {
      followHead(from);
      new MutationObserver(() => followHead(from)).observe(from.head, { childList: true, subtree: true, characterData: true, attributes: true });
    };
    if (from.readyState === "loading") from.addEventListener("DOMContentLoaded", watch);
    else watch();
    let own: PageSide | null = null;
    at.addEventListener("pagehide", () => {
      own = page;
      page = null;
      // Its code ends with the page. The next one brings another.
      if (panel) panel.inert = true;
    });
    at.addEventListener("pageshow", ({ persisted }) => {
      if (!persisted) return;
      // The back button brought everything back as it was.
      page = own;
      if (panel) panel.inert = false;
    });
  };
  const isReadable = (): boolean => {
    try {
      return main.frame.contentDocument !== null && /^https?:/.test(main.page.location.href);
    } catch {
      return false; // a page of another origin
    }
  };
  const loaded = (): void => {
    const wasFirst = isFirst;
    isFirst = false;
    if (!isReadable()) {
      if (wasFirst) return giveUp("The browser does not show this page in a frame.");
      // What cannot be in a frame gets the whole tab. If it is a page of this app, giveUp() is next.
      location.href = target ?? location.href;
      return;
    }
    // An answer that is no page of the app has no boot.ts in it.
    enter(main.page);
    if (wasFirst && document.activeElement === document.body) main.page.focus();
    setTimeout(() => {
      if (page || !isOpen) return;
      panel?.remove();
      panel = null;
      note.hidden = false;
      refill(note, "There is no panel here, because the app did not make this page.", button("Leave the frame", () => {
        save({ isOpen: false });
        location.reload();
      }));
      link(true).leaveRoom({});
    }, PANEL_MS);
  };
  (window as unknown as Record<symbol, unknown>)[STAGE] = { enter };

  // --- The document around it
  document.head.append(Object.assign(document.createElement("meta"), { name: "viewport", content: "width=device-width" }));
  root.lang = "en";
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(STAGE_CSS);
  // A security policy of the page counts here too, and it may forbid <style>.
  document.adoptedStyleSheets = [sheet];
  document.body.append(stage, textSize);
  textSize.hidden = true;
  new ResizeObserver(layOut).observe(floor);
  window.addEventListener("keydown", (event) => {
    if (!isShortcut(event)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    page?.toggle();
  }, { capture: true });
  // The same, but the page had been left in the frame first, and the frame shows what the browser has for that.
  window.addEventListener("pageshow", ({ persisted }) => {
    if (persisted && !isReadable()) location.reload();
  });
  document.addEventListener("securitypolicyviolation", ({ effectiveDirective }) => {
    if (/^(frame|child)-src/.test(effectiveDirective)) giveUp(`The page forbids frames with its Content-Security-Policy: ${effectiveDirective}.`);
  });
  layOut();
  main.open(location.href);
};

if (startsTooOften()) giveUp("The page leaves every frame by itself, probably because of window.top.");
else start();
