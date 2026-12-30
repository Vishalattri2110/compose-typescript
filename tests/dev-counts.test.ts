import { afterEach, describe, expect, it, vi } from "vitest";
import { nameOf } from "../src/dev/panel/composables.ts";
import { createTreeView } from "../src/dev/panel/tree-view.ts";
import { activeCompositions, type Group } from "../src/runtime/composer.ts";
import { Column, flushSync, key, mutableStateOf, renderComposable, type Composition } from "../src/framework.ts";
import { Text } from "../src/ui/index.ts";

let app: Composition | null = null;
afterEach(() => {
  app?.dispose();
  app = null;
  vi.restoreAllMocks();
});
const find = (name: string): Group[] => {
  const found: Group[] = [];
  const visit = (g: Group): void => {
    if (g.restartable && g.parent && nameOf(g) === name) found.push(g);
    g.children.forEach(visit);
  };
  for (const composition of activeCompositions()) visit(composition["root"]);
  return found;
};
const counts = (name: string) => find(name).map(({ runs, skips }) => [runs, skips]);

describe("counting runs and skips", () => {
  const turn = mutableStateOf(0);
  const Row = ({ id, turn: now }: { id: number; turn: number }) => Text(`${id} ${now}`);
  const Still = ({ id }: { id: number }) => Text(`still ${id}`);
  const Page = () => {
    const now = turn.value;
    Column({}, () => {
      for (const id of [1, 2]) key(id, () => { Row({ id, turn: id === 1 ? now : 0 }); Still({ id }); });
    });
  };

  it("starts with the page, without anybody who listens", () => {
    turn.value = 0;
    app = renderComposable(document.createElement("div"), () => Page());
    expect([counts("Page"), counts("Row"), counts("Still")]).toEqual([[[1, 0]], [[1, 0], [1, 0]], [[1, 0], [1, 0]]]);
    for (let i = 0; i < 3; i++) {
      turn.value++;
      flushSync();
    }
    expect([counts("Page"), counts("Row"), counts("Still")]).toEqual([[[4, 0]], [[4, 0], [1, 3]], [[1, 3], [1, 3]]]);
  });

  it("shows both next to the name in the tree", () => {
    Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get: () => 600 });
    app = renderComposable(document.createElement("div"), () => Page());
    turn.value++;
    flushSync();
    const tree = createTreeView({ onChoose: () => {}, onHover: () => {}, onToggle: () => {} });
    tree.update([...find("Page"), ...find("Row")].map((group) => ({ group, depth: 0, hasChildren: false, isOpen: true, isAround: false })), null);
    expect([...tree.element.querySelectorAll(".counts")].map((each) => each.textContent)).toEqual(["2 runs, 0 skips", "2 runs, 0 skips", "1 run, 1 skip"]);
    Reflect.deleteProperty(HTMLElement.prototype, "clientHeight");
  });
});
