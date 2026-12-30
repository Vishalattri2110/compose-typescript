// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  DisposableEffect, Element, ErrorBoundary, Modifier, flushSync, key, movableContentOf, mutableStateListOf, mutableStateOf, remember, renderToString, type Content,
} from "../src/framework.ts";
import type { Host, HostNode, HostProps } from "../src/host/types.ts";
import { Composition } from "../src/runtime/composer.ts";
import { keptNames } from "../src/style/css-registry.ts";

const node = (globalThis as unknown as { process: { getBuiltinModule: (name: string) => any } }).process;
node.getBuiltinModule("node:v8").setFlagsFromString("--expose-gc");
const collect = node.getBuiltinModule("node:vm").runInNewContext("gc") as () => void;
const heap = (): number => {
  for (let i = 0; i < 3; i++) collect();
  return node.getBuiltinModule("node:process").memoryUsage().heapUsed / 1e6;
};

/** Elements without a browser, so what grows is ours. */
class PlainHost implements Host {
  readonly interactive = true;
  create(tag: string): HostNode { return { tag, children: [] }; }
  append(parent: HostNode, child: HostNode): void { (parent as { children: HostNode[] }).children.push(child); }
  update(element: HostNode, props: HostProps): void { (element as { props: HostProps }).props = props; }
  place(parent: HostNode, children: HostNode[]): void { (parent as { children: HostNode[] }).children = children; }
}
const show = (content: Content): Composition => {
  const composition = new Composition(new PlainHost(), { children: [] });
  composition.render(content);
  return composition;
};

/** MB that `count` updates leave behind, once everything has been there for a while. */
const growth = async (update: (n: number) => void, count: number): Promise<number> => {
  let before = 0;
  for (let n = 0; n < count; n++) {
    if (n === count / 10) before = heap();
    update(n);
    // What is queued has its turn, as between two events.
    if (n % 100 === 0) await Promise.resolve();
  }
  await Promise.resolve();
  return heap() - before;
};

describe("a page that is open for a long time", () => {
  it("does not grow with 100,000 updates", async () => {
    const [turn, rows, isWide] = [mutableStateOf(0), mutableStateListOf<number>(...Array.from({ length: 20 }, (_, i) => i)), mutableStateOf(false)];
    const Row = (id: number, now: number, onClick: () => number) => {
      const opened = remember(() => mutableStateOf(0));
      DisposableEffect(id, () => () => { opened.value = 0; });
      Element("li", { modifier: Modifier.padding(8).style({ left: `${now}px` }).attr("title", `row ${id}`), on: { click: onClick }, text: `${id} ${now}` });
    };
    const page = show(() => {
      const player = remember(() => movableContentOf(() => { Element("video", {}); }));
      if (isWide.value) Element("aside", {}, () => player()); else player();
      ErrorBoundary({ fallback: () => {} }, () => { for (const id of rows) key(id, () => Row(id, id === rows[0] ? turn.value : 0, () => id)); });
    });
    const grown = await growth((n) => {
      turn.value = n;
      // Every number is another key, as with messages that come and go.
      if (n % 5 === 0) { rows.splice(n % rows.length, 1); rows.push(n + 100); }
      if (n % 7 === 0) [rows[1], rows[18]] = [rows[18], rows[1]];
      if (n % 11 === 0) isWide.value = !isWide.value;
      flushSync();
    }, 100_000);
    page.dispose();
    expect(grown).toBeLessThan(0.5);
  });

  it("does not keep a name for every value that people chose", async () => {
    const page = (n: number) => renderToString(() => Element("p", { modifier: Modifier.color(`rgb(${n % 256} ${(n >> 8) % 256} ${n >> 16})`), text: "a" }));
    expect(await growth((n) => { page(n); }, 20_000)).toBeLessThan(1);
    expect(keptNames()).toBeLessThanOrEqual(4000);
  });
});
