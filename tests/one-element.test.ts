import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  Element, ErrorBoundary, Modifier, ReusableContent, flushSync, key, movableContentOf, mutableStateOf, remember, renderComposable, renderToString, type Composition, type Content,
} from "../src/framework.ts";
import { emit } from "../src/runtime/index.ts";
import { currentGroup, type Group } from "../src/runtime/composer.ts";
import { compositionPath } from "../src/saveable/composition-path.ts";

let box: HTMLElement;
let app: Composition | undefined;
let made = 0;
beforeEach(() => {
  document.body.innerHTML = "";
  box = document.createElement("div");
  document.body.append(box);
  made = 0;
});
afterEach(() => {
  app?.dispose();
  app = undefined;
  vi.restoreAllMocks();
});
const show = (content: Content) => (app = renderComposable(box, content));
const set = <T>(state: { value: T }, value: T) => { state.value = value; flushSync(); };
/** Shows how many of its kind were made before it, so state that got lost is seen. */
const Counted = (name: string) => { const n = remember(() => ++made); Element("i", { text: `${name}${n}` }); };
const groupsBelow = (g: Group): number => g.children.reduce((sum, child) => sum + 1 + groupsBelow(child), 0);

it("a composable that only makes an element has one group with it", () => {
  const Text = (text: string) => emit("span", { text });
  const Box = (content: Content) => emit("div", {}, content);
  let root!: Group;
  show(() => { root = currentGroup("test"); Box(() => { Text("a"); Text("b"); }); });
  expect(box.innerHTML).toBe("<div><span>a</span><span>b</span></div>");
  expect(groupsBelow(root)).toBe(3);
});

describe("something next to the element", () => {
  it("leaves the content of the element as it is, from the first time on", () => {
    const n = mutableStateOf(0);
    const Two = () => { const now = n.value; emit("p", { attrs: { title: String(now) } }, () => { Counted("a"); Counted("b"); }); Counted(`c${now}-`); };
    show(() => Two());
    expect(box.innerHTML).toBe('<p title="0"><i>a1</i><i>b2</i></p><i>c0-3</i>');
    const before = [...box.querySelectorAll("*")];
    for (const turn of [1, 2]) {
      set(n, turn);
      expect(box.innerHTML).toBe(`<p title="${turn}"><i>a1</i><i>b2</i></p><i>c${turn}-3</i>`);
      expect([...box.querySelectorAll("*")].every((el, i) => el === before[i])).toBe(true);
    }
  });

  it("can come later, before or after it, and go away again", () => {
    const [first, last, turn] = [mutableStateOf(false), mutableStateOf(false), mutableStateOf(0)];
    const Changing = () => {
      if (first.value) Counted("first");
      emit("p", { attrs: { title: String(turn.value) } }, () => { Counted("in"); if (last.value) Counted("more"); });
      if (last.value) Counted("last");
    };
    const wanted = (title: number, inside: string, before = "", after = "") => `<b>x</b>${before}<p title="${title}">${inside}</p>${after}<b>y</b>`;
    for (const order of [[first, last], [last, first]]) {
      made = 0;
      first.value = last.value = false;
      turn.value = 0;
      box.innerHTML = "";
      show(() => { Element("b", { text: "x" }); Changing(); Element("b", { text: "y" }); });
      const [p, inside] = [box.querySelector("p"), box.querySelector("p i")];
      expect(box.innerHTML).toBe(wanted(0, "<i>in1</i>"));
      set(order[0], true);
      set(turn, 1);
      set(order[1], true);
      const [f, m, l] = order[0] === first ? [2, 3, 4] : [4, 2, 3];
      expect(box.innerHTML).toBe(wanted(1, `<i>in1</i><i>more${m}</i>`, `<i>first${f}</i>`, `<i>last${l}</i>`));
      set(first, false);
      set(last, false);
      set(turn, 2);
      expect(box.innerHTML).toBe(wanted(2, "<i>in1</i>"));
      expect([box.querySelector("p"), box.querySelector("p i")]).toEqual([p, inside]);
      expect(box.querySelector("p i") === inside && box.querySelector("p") === p).toBe(true);
      app!.dispose();
    }
  });

  it("does not start again what is attached to the element", () => {
    const log: string[] = [];
    const isMore = mutableStateOf(false);
    const attached = Modifier.attach({ name: "test", value: 1, setup: () => { log.push("on"); return () => { log.push("off"); }; } });
    const Changing = () => { emit("p", attached.toProps(), () => Counted("a")); if (isMore.value) Counted("b"); };
    const isShown = mutableStateOf(true);
    show(() => { if (isShown.value) Changing(); });
    set(isMore, true);
    set(isMore, false);
    expect(log).toEqual(["on"]);
    set(isShown, false);
    expect(log).toEqual(["on", "off"]);
  });
});

describe("another element, or none", () => {
  it("takes its place, and the old content is over", () => {
    const tag = mutableStateOf<string | null>("p");
    const Changing = () => { if (tag.value) emit(tag.value, {}, () => Counted(tag.value!)); };
    show(() => { Element("b", {}); Changing(); Element("b", {}); });
    for (const [next, inside] of [["p", "<p><i>p1</i></p>"], ["ul", "<ul><i>ul2</i></ul>"], [null, ""], ["p", "<p><i>p3</i></p>"], ["p", "<p><i>p3</i></p>"], [null, ""], ["ul", "<ul><i>ul4</i></ul>"]] as const) {
      set(tag, next);
      expect(box.innerHTML).toBe(`<b></b>${inside}<b></b>`);
    }
  });

  it("also when it has text now, or had it before", () => {
    const text = mutableStateOf<string | null>("a");
    const Changing = () => { const now = text.value; if (now === null) emit("p", {}, () => Counted("a")); else emit("p", { text: now }); };
    show(() => Changing());
    const p = box.querySelector("p");
    for (const [next, wanted] of [[null, "<p><i>a1</i></p>"], ["b", "<p>b</p>"], [null, "<p><i>a2</i></p>"]] as const) {
      set(text, next);
      expect(box.innerHTML).toBe(wanted);
      expect(box.querySelector("p")).toBe(p);
    }
  });
});

describe("content that fails", () => {
  it("is replaced, and comes back", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const isBroken = mutableStateOf(false);
    const Fragile = () => { emit("p", {}, () => { Counted("a"); if (isBroken.value) throw new Error("no"); Counted("b"); }); };
    show(() => ErrorBoundary({ fallback: (_, retry) => Element("button", { on: { click: retry } }) }, () => Fragile()));
    expect(box.innerHTML).toBe("<p><i>a1</i><i>b2</i></p>");
    set(isBroken, true);
    expect(box.innerHTML).toBe("<button></button>");
    isBroken.value = false;
    box.querySelector("button")!.click();
    flushSync();
    expect(box.innerHTML).toBe("<p><i>a3</i><i>b4</i></p>");
  });

  it("does not take in what a composable makes after it caught the error", () => {
    const Careful = () => { try { emit("p", {}, () => { Counted("a"); throw new Error("no"); }); } catch { emit("b", {}); } };
    const turn = mutableStateOf(0);
    show(() => { void turn.value; Careful(); });
    expect(box.innerHTML).toBe("<p><i>a1</i></p><b></b>");
    set(turn, 1);
    expect(box.innerHTML).toBe("<p><i>a1</i></p><b></b>");
  });
});

it("moves with movable content, and starts over in reusable content", () => {
  const isWide = mutableStateOf(false);
  const which = mutableStateOf(1);
  const Card = () => emit("p", {}, () => Counted("a"));
  show(() => {
    const card = remember(() => movableContentOf(() => Card()));
    if (isWide.value) emit("aside", {}, () => card()); else card();
    ReusableContent(which.value, () => Card());
  });
  const [moving, reused] = [...box.querySelectorAll("p")];
  expect(box.innerHTML).toBe("<p><i>a1</i></p><p><i>a2</i></p>");
  set(isWide, true);
  expect(box.innerHTML).toBe("<aside><p><i>a1</i></p></aside><p><i>a2</i></p>");
  set(which, 2);
  expect(box.innerHTML).toBe("<aside><p><i>a1</i></p></aside><p><i>a3</i></p>");
  expect([...box.querySelectorAll("p")].every((p, i) => p === [moving, reused][i])).toBe(true);
});

it("the path that saved values are found by is the same with and without a group for the element", () => {
  const paths: Record<string, Set<string>> = {};
  const [turn, isMore] = [mutableStateOf(0), mutableStateOf(false)];
  const Note = (name: string) => { void turn.value; (paths[name] ??= new Set()).add(compositionPath(currentGroup("test"))); };
  const Page = () => {
    void turn.value;
    const id = isMore.value ? 1 : 0;
    // Another one for every turn, so all of it is made anew.
    key("same", () => {
      emit("div", {}, () => { (paths.inside ??= new Set()).add(compositionPath(currentGroup("test"))); key(turn.value, () => Note("deep")); Note("content"); });
      if (id) { (paths.next ??= new Set()).add(compositionPath(currentGroup("test"))); Note("beside"); }
    });
  };
  const Merged = () => {
    void turn.value;
    emit("div", {}, () => { (paths.merged ??= new Set()).add(compositionPath(currentGroup("test"))); Note("in merged"); });
    (paths["next to merged"] ??= new Set()).add(compositionPath(currentGroup("test")));
    if (isMore.value) Note("beside merged");
  };
  show(() => { Page(); Merged(); });
  for (const more of [false, true, true, false]) { isMore.value = more; set(turn, turn.value + 1); }
  const { deep, ...others } = paths;
  expect(deep.size).toBe(5);
  for (const [name, found] of Object.entries(others)) expect(found.size, name).toBe(1);
  const different = Object.values(others).map((found) => [...found][0]);
  expect(new Set(different).size).toBe(different.length);
});

it("finished HTML is the same, and is taken over as it is", () => {
  const Two = () => { emit("p", {}, () => { Element("i", { text: "a" }); }); emit("p", { text: "b" }); };
  const One = () => emit("p", {}, () => { Two(); });
  const Page = () => { One(); Two(); key(1, () => One()); };
  const { html } = renderToString(Page);
  expect(html).toBe("<p><p><i>a</i></p><p>b</p></p><p><i>a</i></p><p>b</p><p><p><i>a</i></p><p>b</p></p>");
  // Not through innerHTML, which does not put a <p> into another one.
  const make = (node: ChildNode): Node => node.cloneNode(true);
  show(Page);
  const copy = document.createElement("div");
  copy.append(...[...box.childNodes].map(make));
  const before = [...copy.querySelectorAll("*")];
  app!.dispose();
  app = renderComposable(copy, Page);
  expect(copy.innerHTML).toBe(html);
  expect([...copy.querySelectorAll("*")].every((el, i) => el === before[i])).toBe(true);
});

it("an element without content that gets some later has no text in front of it", () => {
  const step = mutableStateOf(0);
  // Two of them, so that one has a group of its own.
  const Changing = () => { const now = step.value; for (const _ of [1, 2]) { if (now === 0) emit("p", { text: "text" }); else if (now === 1) emit("p", {}); else emit("p", {}, () => Counted("a")); } };
  show(() => Changing());
  set(step, 2);
  expect(box.innerHTML).toBe("<p><i>a1</i></p><p><i>a2</i></p>");
});
