import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAppPlaces } from "../src/dev/findings/app-places.ts";
import { contrastOf } from "../src/dev/findings/contrast.ts";
import { createFindingStore, type FindingStore } from "../src/dev/findings/finding-store.ts";
import { findLargeParts } from "../src/dev/findings/large-page.ts";
import { findNameless, findOddClicks } from "../src/dev/findings/operable.ts";
import { watchPage, type PageAudit } from "../src/dev/findings/page-audit.ts";
import { findPictures } from "../src/dev/findings/pictures.ts";
import { Column, Element as Tag, Modifier, flushSync, mutableStateOf, renderComposable, type Composition } from "../src/framework.ts";
import { Text } from "../src/ui/index.ts";
import { answerLikeDevServer } from "./dev-server-answers.ts";

let app: Composition;
let audit: PageAudit;
let store: FindingStore;
const RULES = [findLargeParts, findPictures, findNameless, findOddClicks];
beforeEach(() => {
  store = createFindingStore();
  answerLikeDevServer();
  // happy-dom has no layout.
  vi.spyOn(Element.prototype, "getClientRects").mockReturnValue([{}] as unknown as DOMRectList);
  audit = watchPage(store, createAppPlaces(), RULES);
});
afterEach(() => {
  audit.stop();
  app.dispose();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});
const show = (content: () => void) => { app = renderComposable(document.body.appendChild(document.createElement("div")), content); };
const lookTwice = async () => {
  await audit.look();
  await audit.look();
};
const words = () => store.all.map((finding) => finding.words);
const boxOf = (height: number, width = 100, top = 0) => vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({ height, width, top, bottom: top + height, left: 0, right: width, x: 0, y: top, toJSON: () => "" });

describe("a look at the page", () => {
  it("only tells what is there twice, and takes it back once it is repaired", async () => {
    const isNamed = mutableStateOf(false);
    show(() => Tag("input", { attrs: { type: "text", "aria-label": isNamed.value ? "Name" : undefined } }));
    await audit.look();
    expect(store.all).toEqual([]);
    await audit.look();
    expect(words()).toEqual([expect.stringMatching(/^A field has no name/)]);
    isNamed.value = true;
    flushSync();
    await audit.look();
    expect(store.all).toEqual([]);
  });

  it("finds fields and buttons without a name, and no others", async () => {
    show(() => {
      Tag("label", {}, () => { Text("Email"); Tag("input"); });
      Tag("input", { attrs: { placeholder: "Search" } });
      Tag("input", { attrs: { type: "hidden" } });
      Tag("button", { attrs: { role: "switch" }, text: "Sold" });
      Tag("button", {}, () => Tag("img", { attrs: { alt: "Close", src: "x.svg" } }));
      Tag("div", { attrs: { "aria-hidden": "true" } }, () => Tag("button"));
    });
    await lookTwice();
    expect(words()).toEqual([]);
    app.dispose();
    show(() => { Tag("button", {}, () => Tag("span", { attrs: { "aria-hidden": "true" }, text: "x" })); });
    await lookTwice();
    expect(words()).toEqual([expect.stringMatching(/^A button has no name/)]);
  });

  it("finds a click on something that is no button", async () => {
    const press = () => {};
    show(() => {
      Tag("button", { on: { click: press }, text: "Good" });
      Text("Good too", { modifier: Modifier.clickable(press) });
      Tag("div", { on: { click: press } }, () => Tag("button", { text: "The one that counts" }));
    });
    await lookTwice();
    expect(words()).toEqual([]);
    app.dispose();
    show(() => Tag("div", { on: { click: press }, text: "Odd" }));
    await lookTwice();
    expect(words()).toEqual([expect.stringMatching(/^Something can be clicked, but is no button/)]);
  });

  it("finds a long list, unless it is a short one or not high", async () => {
    show(() => Column({}, () => { for (let i = 0; i < 320; i++) Tag("p", { text: String(i) }); }));
    boxOf(500);
    await lookTwice();
    expect(words()).toEqual([]);
    boxOf(50_000);
    await lookTwice();
    expect(words()).toEqual([expect.stringMatching(/^\w+.* has 320 rows, and nearly all of them are out of view\.$/)]);
    expect(store.all[0]).toMatchObject({ price: "320 elements", advice: expect.stringContaining("LazyColumn") });
  });

  it("finds pictures that are too large or loaded too early", async () => {
    const pictures = { naturalWidth: 2000, naturalHeight: 1500, complete: true, currentSrc: "http://localhost/hills.jpg" };
    for (const [name, value] of Object.entries(pictures)) Object.defineProperty(HTMLImageElement.prototype, name, { configurable: true, get: () => value });
    boxOf(75, 100, 9000);
    show(() => Tag("img", { attrs: { src: "/hills.jpg", alt: "Hills", loading: "lazy", width: "100", height: "75" } }));
    await lookTwice();
    expect(words()).toEqual([expect.stringContaining("2000 × 1500 for 200 × 150 pixels")]);
    app.dispose();
    boxOf(750, 1000, 9000);
    show(() => Tag("img", { attrs: { src: "/hills.jpg", alt: "Hills", width: "1000", height: "750" } }));
    await lookTwice();
    expect(words()).toEqual([expect.stringMatching(/^A picture is loaded with the page, although it is far below/)]);
    for (const name of Object.keys(pictures)) Reflect.deleteProperty(HTMLImageElement.prototype, name);
  });

  it("counts contrast as WCAG does", () => {
    expect(contrastOf([0, 0, 0, 1], [255, 255, 255, 1])).toBeCloseTo(21);
    expect(contrastOf([118, 118, 118, 1], [255, 255, 255, 1])).toBeCloseTo(4.54, 2);
  });
});
