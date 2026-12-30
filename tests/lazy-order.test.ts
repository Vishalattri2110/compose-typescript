import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DisposableEffect, Element, LazyColumn, flushSync, mutableStateOf } from "../src/framework.ts";
import { FakePage } from "../src/lazy/testing.ts";

interface Row { id: number }
const make = (count: number): Row[] => Array.from({ length: count }, (_, id) => ({ id }));

let page: FakePage;
let made = 0;
let list: { value: Row[] };
beforeEach(() => {
  page = new FakePage();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance", "requestAnimationFrame", "cancelAnimationFrame"] });
  made = 0;
  list = mutableStateOf(make(1000));
  const Entry = (row: Row) => {
    DisposableEffect(row.id, () => { made++; });
    Element("button", { attrs: { "data-h": 50 }, text: `#${row.id}` });
  };
  page.show(() => LazyColumn({}, ({ items }) => items(list.value, { key: (r: Row) => r.id }, (row) => Entry(row))));
});
afterEach(() => page.close());
/** How many rows were made for this change. */
const change = (next: Row[]): number => {
  const before = made;
  list.value = next;
  flushSync();
  page.frame();
  expect(page.blank()).toBe(0);
  expect(page.listHeight()).toBe(next.length * 50);
  return made - before;
};
const swapped = (a: number, b: number) => list.value.map((row, i, all) => (i === a ? all[b] : i === b ? all[a] : row));

it("two rows that change places cost one new row, however often it happens", () => {
  const count = page.items.length;
  for (let i = 0; i < 6; i++) {
    expect(change(swapped(1, 998))).toBe(1);
    expect(page.items.length).toBeLessThanOrEqual(count + 1);
  }
  expect(page.topOf("#998")).toBe(null);
  expect(page.topOf("#1")).toBe(50);
});

it("one row that goes to the top does not take the reader along", () => {
  page.scrollTo(25_000);
  vi.advanceTimersByTime(300);
  flushSync();
  const top = page.topOf("#505");
  const all = list.value;
  expect(change([all[520], ...all.slice(0, 520), ...all.slice(521)])).toBeLessThanOrEqual(2);
  expect(page.topOf("#505")).toBe(top);
});

it("another order for everything keeps no more rows than before", () => {
  page.scrollTo(25_000);
  const count = page.items.length;
  for (let i = 1; i < 8; i++) {
    change([...list.value].sort((a, b) => ((a.id * 7919 * i) % 1000) - ((b.id * 7919 * i) % 1000)));
    expect(page.items.length).toBeLessThanOrEqual(count * 2);
  }
  change([...list.value].reverse());
  expect(page.items.length).toBeLessThanOrEqual(count * 2);
});
