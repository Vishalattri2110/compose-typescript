import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  Column, DisposableEffect, Element, ErrorBoundary, LaunchedEffect, ReusableContent, ReusableContentHost, SideEffect, flushSync, key, movableContentOf, mutableStateOf, remember, renderComposable,
  renderToString, type Composition, type Content,
} from "../src/framework.ts";
import { activeCompositions, type Group } from "../src/runtime/composer.ts";

let boxes: HTMLElement[] = [];
let apps: Composition[] = [];
beforeEach(() => {
  document.body.innerHTML = "";
  boxes = [];
});
afterEach(() => {
  for (const app of apps) app.dispose();
  apps = [];
  vi.restoreAllMocks();
});
const show = (content: Content, html = "") => {
  const box = document.createElement("div");
  box.innerHTML = html;
  document.body.append(box);
  boxes.push(box);
  apps.push(renderComposable(box, content));
  return box;
};
const all = (box: Element, selector: string) => [...box.querySelectorAll<HTMLElement>(selector)];

/** The same numbers in every run, so a failure can be repeated. */
const randomFrom = (seed: number) => (below: number): number => {
  seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
  return (seed >> 8) % below;
};

describe("entries of a list", () => {
  interface Entry { key: string | number; id: number }
  /** What each one is found by, written as simply as it gets: the first with the same key that is left. */
  const expected = (before: Entry[], keys: Entry["key"][], nextId: () => number) => {
    const left = [...before];
    const after = keys.map((k) => {
      const i = left.findIndex((entry) => entry.key === k);
      return i < 0 ? { key: k, id: nextId() } : left.splice(i, 1)[0];
    });
    return { after, gone: left.map(({ id }) => id) };
  };

  const changes: Record<string, (keys: Entry["key"][], random: (below: number) => number) => Entry["key"][]> = {
    remove: (keys, random) => keys.filter((_, i) => i !== random(keys.length || 1)),
    "remove many": (keys, random) => keys.filter(() => random(3) > 0),
    insert: (keys, random) => keys.toSpliced(random(keys.length + 1), 0, random(40)),
    "insert a word": (keys, random) => keys.toSpliced(random(keys.length + 1), 0, String(random(40))),
    swap: (keys, random) => {
      const [a, b] = [random(keys.length || 1), random(keys.length || 1)];
      return keys.map((k, i) => (i === a ? keys[b] : i === b ? keys[a] : k));
    },
    reverse: (keys) => [...keys].reverse(),
    shuffle: (keys, random) => keys.map((k) => [random(1000), k] as const).sort(([a], [b]) => a - b).map(([, k]) => k),
    "move to the front": (keys, random) => { const i = random(keys.length || 1); return [...keys.slice(i, i + 1), ...keys.slice(0, i), ...keys.slice(i + 1)]; },
    "other ones": (keys) => keys.map((_, i) => 100 + i),
    clear: () => [],
    nothing: (keys) => [...keys],
    fill: (_, random) => Array.from({ length: random(30) }, () => random(40)),
  };

  it("are found again by their key, also when it is there more than once", () => {
    for (let seed = 1; seed <= 40; seed++) {
      const random = randomFrom(seed);
      let [real, ideal] = [0, 0];
      let gone: number[] = [];
      const keys = mutableStateOf<Entry["key"][]>([]);
      const box = show(() => Element("ul", {}, () => {
        Element("li", { text: "first" });
        for (const k of keys.value) key(k, () => {
          const id = remember(() => real++);
          DisposableEffect(id, () => () => { gone.push(id); });
          if (id % 3) Element("li", { text: `${typeof k} ${k} ${id}` });
          if (id % 4) Element("li", { text: `${id} too` });
        });
        Element("li", { text: "last" });
      }));
      let entries: Entry[] = [];
      let elements = new Map<string, Element>();
      for (let step = 0; step < 40; step++) {
        const names = Object.keys(changes);
        const name = names[random(names.length)];
        gone = [];
        keys.value = changes[name](keys.value, random);
        flushSync();
        const { after, gone: over } = expected(entries, keys.value, () => ideal++);
        entries = after;
        const wanted = ["first", ...entries.flatMap(({ key: k, id }) => [...(id % 3 ? [`${typeof k} ${k} ${id}`] : []), ...(id % 4 ? [`${id} too`] : [])]), "last"];
        const place = `seed ${seed}, step ${step}, ${name}`;
        expect(all(box, "li").map((li) => li.textContent), place).toEqual(wanted);
        expect(gone, place).toEqual(over);
        const now = new Map(all(box, "li").map((li) => [li.textContent!, li]));
        for (const [text, li] of now) if (elements.has(text)) expect(elements.get(text), place).toBe(li);
        elements = now;
      }
    }
  });

  it("without key() are found again by their place", () => {
    const count = mutableStateOf(3);
    const label = mutableStateOf("a");
    let made = 0;
    const Entry = (text: string) => { const n = remember(() => ++made); Element("li", { text: `${n} ${text}` }); };
    const box = show(() => { for (let i = 0; i < count.value; i++) Entry(`${label.value}${i}`); });
    for (const [next, wanted] of [[5, "1 b0,2 b1,3 b2,4 b3,5 b4"], [1, "1 c0"], [2, "1 d0,6 d1"], [0, ""]] as const) {
      count.value = next;
      label.value = String.fromCharCode(label.value.charCodeAt(0) + 1);
      flushSync();
      expect(all(box, "li").map((li) => li.textContent).join()).toBe(wanted);
    }
  });

  it("only touch what is not in its place", () => {
    const keys = mutableStateOf(Array.from({ length: 50 }, (_, i) => i));
    const box = show(() => Element("ul", {}, () => { for (const k of keys.value) key(k, () => Element("li", { text: String(k) })); }));
    const ul = box.querySelector("ul")!;
    const calls = () => {
      const insert = vi.spyOn(ul, "insertBefore");
      flushSync();
      const { length } = insert.mock.calls;
      insert.mockRestore();
      return length;
    };
    keys.value = keys.value.filter((k) => k !== 7);
    expect(calls()).toBe(0);
    keys.value = keys.value.map((k) => (k === 1 ? 48 : k === 48 ? 1 : k));
    expect(calls()).toBe(2);
    keys.value = [...keys.value, 60, 61];
    expect(calls()).toBe(2);
    keys.value = [...keys.value.slice(1), keys.value[0]];
    expect(calls()).toBe(1);
  });
});

describe("a group that is gone", () => {
  it("lets go of everything below it", () => {
    const isShown = mutableStateOf(true);
    const box = show(() => {
      if (isShown.value) Element("section", {}, () => {
        const big = remember(() => ({ much: "text" }));
        Column(() => Element("p", { text: big.much, on: { click: () => big } }));
      });
    });
    const root = activeCompositions().at(-1)!["root"];
    const groups: Group[] = [];
    const visit = (g: Group) => { groups.push(g); g.children.forEach(visit); };
    visit(root);
    const [section] = groups.filter((g) => (g.node as Element | null)?.localName === "section");
    const below = groups.slice(groups.indexOf(section));
    isShown.value = false;
    flushSync();
    expect(box.innerHTML).toBe("");
    expect(below.length).toBeGreaterThan(3);
    for (const g of below) {
      expect(g.disposed).toBe(true);
      expect([g.children.length, g.args.length, g.slot, g.result, g.node, g.lambdas, g.deps.size]).toEqual([0, 0, null, null, null, null, 0]);
    }
  });
});

describe("what is new is put together before it is on the page", () => {
  it("and goes there in one piece", () => {
    const isShown = mutableStateOf(false);
    const box = show(() => { if (isShown.value) Element("section", {}, () => Element("ul", {}, () => { for (const k of [1, 2, 3]) key(k, () => Element("li", { text: String(k) })); })); });
    const seen: string[] = [];
    const insert = vi.spyOn(box, "insertBefore").mockImplementation(function (this: Element, node, next) { seen.push((node as Element).outerHTML); return Element_insertBefore.call(this, node, next) as never; });
    isShown.value = true;
    flushSync();
    insert.mockRestore();
    expect(seen).toEqual(["<section><ul><li>1</li><li>2</li><li>3</li></ul></section>"]);
    expect(box.innerHTML).toBe(seen[0]);
  });
  const Element_insertBefore = Node.prototype.insertBefore;

  it("without what a part made before it failed", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const isBroken = mutableStateOf(true);
    const box = show(() => Element("main", {}, () => {
      Element("p", { text: "before" });
      ErrorBoundary({ fallback: (_, retry) => Element("button", { text: "again", on: { click: retry } }) }, () => {
        Element("p", { text: "half" });
        Element("div", {}, () => { Element("i", { text: "inside" }); if (isBroken.value) throw new Error("no"); });
      });
      Element("p", { text: "after" });
    }));
    expect(box.innerHTML).toBe("<main><p>before</p><button>again</button><p>after</p></main>");
    isBroken.value = false;
    box.querySelector("button")!.click();
    flushSync();
    expect(box.innerHTML).toBe("<main><p>before</p><p>half</p><div><i>inside</i></div><p>after</p></main>");
  });

  it("also when nobody catches the error, and the page goes on later", () => {
    const isShown = mutableStateOf(false);
    const isBroken = mutableStateOf(true);
    const extra = mutableStateOf(false);
    const Broken = () => { if (isBroken.value) throw new Error("no"); Element("i", { text: "fine" }); };
    const box = show(() => { if (isShown.value) Element("main", {}, () => { if (extra.value) Element("b", { text: "extra" }); Element("p", { text: "a" }); Broken(); Element("p", { text: "z" }); }); });
    isShown.value = true;
    expect(() => flushSync()).toThrow("no");
    isBroken.value = false;
    isShown.value = false;
    flushSync();
    isShown.value = true;
    extra.value = true;
    flushSync();
    expect(box.innerHTML).toBe("<main><b>extra</b><p>a</p><i>fine</i><p>z</p></main>");
  });

  it("with content that moves into it, and out again", () => {
    const isWide = mutableStateOf(false);
    let made = 0;
    const box = show(() => {
      const player = remember(() => movableContentOf(() => { const n = remember(() => ++made); Element("video", { attrs: { title: String(n) } }); }));
      if (isWide.value) Element("aside", {}, () => { Element("p", { text: "wide" }); player(); Element("p", { text: "end" }); });
      else { Element("p", { text: "narrow" }); player(); }
    });
    const video = box.querySelector("video");
    for (let i = 0; i < 2; i++) {
      isWide.value = true;
      flushSync();
      expect(box.innerHTML).toBe('<aside><p>wide</p><video title="1"></video><p>end</p></aside>');
      expect(box.querySelector("video")).toBe(video);
      isWide.value = false;
      flushSync();
      expect(box.innerHTML).toBe('<p>narrow</p><video title="1"></video>');
      expect(box.querySelector("video")).toBe(video);
    }
  });

  it("with the chosen option of a <select>, in groups too", () => {
    const value = mutableStateOf("b");
    const isShown = mutableStateOf(false);
    const box = show(() => { if (isShown.value) Element("form", {}, () => Element("select", { value: value.value }, () => {
      Element("option", { text: "a", attrs: { value: "a" } });
      Element("optgroup", {}, () => { for (const v of ["b", "c"]) Element("option", { text: v, attrs: { value: v } }); });
    })); });
    isShown.value = true;
    flushSync();
    expect(box.querySelector("select")!.value).toBe("b");
    value.value = "c";
    flushSync();
    expect(box.querySelector("select")!.value).toBe("c");
  });

  it("with places that are kept for later", () => {
    const active = mutableStateOf(false);
    const which = mutableStateOf(1);
    const box = show(() => Element("main", {}, () => {
      Element("p", { text: "a" });
      ReusableContentHost(active.value, () => ReusableContent(which.value, () => { const n = remember(() => which.value * 10); Element("p", { text: String(n) }); }));
      Element("p", { text: "z" });
    }));
    const texts = () => all(box, "p").map((p) => p.textContent).join();
    expect(texts()).toBe("a,z");
    active.value = true;
    flushSync();
    expect(texts()).toBe("a,10,z");
    const p = all(box, "p")[1];
    which.value = 2;
    flushSync();
    expect(texts()).toBe("a,20,z");
    expect(all(box, "p")[1]).toBe(p);
    active.value = false;
    flushSync();
    expect(texts()).toBe("a,z");
  });
});

describe("effects", () => {
  it("run from the inside of the first to the outside of the last, once everything is on the page", () => {
    const seen: string[] = [];
    const note = (name: string) => {
      SideEffect(() => { seen.push(`${name} side ${document.querySelectorAll("b").length}`); });
      DisposableEffect(1, () => { seen.push(`${name} on`); return () => { seen.push(`${name} off`); }; });
    };
    const Leaf = (name: string) => { note(name); Element("b", { text: name }); };
    const isShown = mutableStateOf(true);
    show(() => { if (isShown.value) Element("div", {}, () => { note("outer"); Leaf("one"); Element("div", {}, () => { Leaf("two"); note("inner"); }); }); });
    expect(seen).toEqual(["outer side 2", "outer on", "one side 2", "one on", "two side 2", "two on", "inner side 2", "inner on"]);
    seen.length = 0;
    isShown.value = false;
    flushSync();
    expect(seen).toEqual(["outer off", "one off", "two off", "inner off"]);
  });

  it("stop when their part leaves, also those that wait for something", async () => {
    const isShown = mutableStateOf(true);
    let aborted = false;
    show(() => { if (isShown.value) LaunchedEffect(1, async ({ signal }) => { await new Promise((done) => signal.addEventListener("abort", done)); aborted = signal.aborted; }); });
    isShown.value = false;
    flushSync();
    await new Promise((done) => setTimeout(done));
    expect(aborted).toBe(true);
  });
});

describe("two pages in one", () => {
  it("do not mix up what they find, also when one is made while the other is composed", () => {
    const n = mutableStateOf(1);
    const inner: HTMLElement[] = [];
    const List = (name: string) => { for (let i = 0; i < n.value; i++) key(i, () => { const at = remember(() => i); Element("i", { text: `${name}${at}` }); }); };
    const outer = show(() => {
      Element("p", { text: "a" });
      const box = remember(() => { const el = document.createElement("div"); inner.push(el); apps.push(renderComposable(el, () => List("in"))); return el; });
      List("out");
      Element("p", { text: String(box.childElementCount) });
    });
    for (const count of [3, 1, 2]) {
      n.value = count;
      flushSync();
      expect(all(outer, "i").map((e) => e.textContent)).toEqual(Array.from({ length: count }, (_, i) => `out${i}`));
      expect(all(inner[0], "i").map((e) => e.textContent)).toEqual(Array.from({ length: count }, (_, i) => `in${i}`));
    }
  });

  it("can stand in an element of the other one", () => {
    const outer = show(() => Element("section", { attrs: { id: "slot" }, text: "" }));
    const slot = outer.querySelector<HTMLElement>("#slot")!;
    const n = mutableStateOf(2);
    const app = renderComposable(slot, () => { for (let i = 0; i < n.value; i++) key(i, () => Element("i", { text: String(i) })); });
    n.value = 0;
    flushSync();
    expect(slot.innerHTML).toBe("");
    app.dispose();
  });
});

describe("finished HTML", () => {
  const Page = (rows: number) => Element("main", { modifier: undefined }, () => {
    Element("h1", { text: "Title" });
    Element("ul", {}, () => { for (let i = 0; i < rows; i++) key(i, () => Element("li", { attrs: { title: `t${i}` } }, () => Element("a", { attrs: { href: "/" }, text: `row ${i}` }))); });
    Element("p", {});
  });
  const html = renderToString(() => Page(3)).html;

  it("is taken over as it is", () => {
    const holder = document.createElement("div");
    holder.innerHTML = html;
    const before = all(holder, "*");
    document.body.append(holder);
    const insert = vi.spyOn(Node.prototype, "insertBefore");
    apps.push(renderComposable(holder, () => Page(3)));
    expect(insert).not.toHaveBeenCalled();
    expect(all(holder, "*")).toEqual(before);
    expect(all(holder, "*").every((el, i) => el === before[i])).toBe(true);
    expect(holder.innerHTML).toBe(html);
  });

  it("is repaired where it is different", () => {
    for (const wrong of [
      html.replace("row 1", "other"), html.replace('title="t1"', 'title="t1" class="old"'), html.replace("<ul>", "<ul><!-- x --> text <li>more</li>"),
      html.replace("</ul>", "<li>one</li><li>two</li></ul>"), html.replace("<p></p>", "<p><b>left over</b></p>"), html.replace("<h1>Title</h1>", "<h2>Title</h2>"), html.replace(/<li.*<\/li>/, ""),
    ]) {
      expect(wrong).not.toBe(html);
      const box = show(() => Page(3), wrong);
      expect(box.innerHTML.replace(' class=""', ""), wrong).toBe(html);
    }
  });
});

describe("what an element has", () => {
  it("keeps a changed text in the same node, and lets go of children for a text", () => {
    const text = mutableStateOf<string | null>("a");
    const box = show(() => { const now = text.value; if (now === null) Element("p", {}, () => Element("i", { text: "child" })); else Element("p", { text: now }); });
    const p = box.querySelector("p")!;
    const node = p.firstChild;
    text.value = "b";
    flushSync();
    expect([p.textContent, p.firstChild === node]).toEqual(["b", true]);
    text.value = "";
    flushSync();
    expect(p.childNodes.length).toBe(0);
  });

  it("is what people wrote into it, when that is what the page says too", () => {
    const text = mutableStateOf("a");
    const other = mutableStateOf(0);
    const box = show(() => Element("p", { attrs: { contenteditable: "true", title: String(other.value) }, text: text.value }));
    const p = box.querySelector("p")!;
    p.textContent = "ab";
    const node = p.firstChild;
    text.value = "ab";
    flushSync();
    expect(p.firstChild).toBe(node);
    // Not taken over by the page, so it goes back.
    p.textContent = "abc";
    other.value++;
    flushSync();
    expect(p.textContent).toBe("ab");
  });

  it("calls the latest handler once, whatever came and went", () => {
    const which = mutableStateOf(0);
    const seen: string[] = [];
    const box = show(() => { const n = which.value; Element("button", { on: n % 3 === 2 ? {} : { click: () => { seen.push(`${n}`); }, ...(n === 1 && { keydown: () => { seen.push("key"); } }) } }); });
    const button = box.querySelector("button")!;
    for (let n = 0; n < 7; n++) {
      which.value = n;
      flushSync();
      button.click();
      button.dispatchEvent(new Event("keydown"));
    }
    expect(seen).toEqual(["0", "1", "key", "3", "4", "6"]);
  });
});

describe("lambdas without key()", () => {
  it("stay the same for the calls whose values stayed the same", () => {
    const names = mutableStateOf(["a", "b", "c"]);
    const withFirst = mutableStateOf(true);
    const runs: string[] = [];
    const Entry = (name: string, onClick: () => string) => { runs.push(name); Element("button", { text: name, on: { click: onClick } }); };
    show(() => {
      const extra = withFirst.value;
      if (extra) Entry("first", () => `first ${extra}`);
      for (const name of names.value) Entry(name, () => name);
    });
    const after = (change: () => void) => { runs.length = 0; change(); flushSync(); return runs.join(); };
    expect(after(() => { names.value = ["a", "x", "c"]; })).toBe("x");
    expect(after(() => { withFirst.value = false; })).toBe("");
    expect(after(() => { names.value = ["a", "x", "c", "d"]; })).toBe("d");
    expect(after(() => { withFirst.value = true; })).toBe("first");
    expect(after(() => { names.value = ["b", "x", "c", "d"]; })).toBe("b");
  });
});
