import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { findings } from "../src/dev/findings/finding-store.ts";
import { createPanel, type DevPanel } from "../src/dev/panel/panel.ts";
import { keepLines } from "../src/dev/panel/kept-lines.ts";
import { Column, derivedStateOf, flushSync, mutableStateOf, remember, renderComposable, type Composition, type MutableState } from "../src/framework.ts";
import { Text } from "../src/ui/index.ts";
import { PATIENCE, answerLikeDevServer } from "./dev-server-answers.ts";

let app: Composition;
let panel: DevPanel;
let count: MutableState<number>;
const Total = ({ value }: { value: { readonly value: string } }) => Text(value.value);
const HomePage = () => {
  count = remember(() => mutableStateOf(3));
  const total = remember(() => derivedStateOf(() => `total ${count.value}`));
  Column({}, () => Text(`count ${count.value}`));
  Total({ value: total });
};
const all = (selector: string) => [...panel.root.querySelectorAll<HTMLElement>(selector)];
const button = (name: string) => all("button").find((each) => (each.getAttribute("aria-label") ?? each.textContent) === name)!;
const text = (selector: string) => all(selector).map((each) => each.textContent);
const place = { file: "/app/src/page.ts", line: 7, column: 3, name: "src/page.ts:7:3" };

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  answerLikeDevServer();
  Element.prototype.scrollTo ??= () => {};
  Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get: () => 600 });
  app = renderComposable(document.body.appendChild(document.createElement("div")), () => HomePage());
  panel = createPanel({ lines: keepLines(), onOpenChange() {} });
  panel.toggle({ takeFocus: false });
});
afterEach(() => {
  panel.close();
  findings.clear();
  app.dispose();
  document.querySelector("compose-typescript-panel")?.remove();
  document.body.replaceChildren();
  vi.restoreAllMocks();
  Reflect.deleteProperty(HTMLElement.prototype, "clientHeight");
});

describe("the tab with the findings", () => {
  it("shows what the button counts, by kind and by cost, and follows the page", async () => {
    button("Findings").click();
    expect(text(".found .empty")).toHaveLength(1);
    findings.put({ id: "a", kind: "waste", cost: 1, words: "Cheap", advice: "Do this", place });
    findings.put({ id: "b", kind: "waste", cost: 9, words: "Dear", price: "9 ms so far", place: null });
    findings.put({ id: "c", kind: "access", cost: 0, words: "No name", place: null });
    await vi.waitFor(() => expect(text(".found .words")).toEqual(["Dear", "Cheap", "No name"]), PATIENCE);
    expect(text(".found h3")).toEqual(["Work and traffic for nothing", "Not everybody can use this"]);
    expect(text(".found .price")).toEqual(["9 ms so far"]);
    expect(text(".found .place")).toEqual(["page.ts:7"]);
    expect(all("[role=status]").some((each) => each.textContent === "3 findings on this page")).toBe(true);
  });

  it("keeps the focus on a line while others are added", async () => {
    findings.put({ id: "a", kind: "waste", cost: 1, words: "Cheap", place });
    button("Findings").click();
    const link = all(".found .place")[0];
    link.focus();
    findings.put({ id: "b", kind: "waste", cost: 9, words: "Dear", place });
    await vi.waitFor(() => expect(text(".found .words")).toHaveLength(2), PATIENCE);
    expect(panel.root.activeElement?.getAttribute("data-id")).toBe("place:a");
  });
});

describe("the users of a state", () => {
  it("are everybody who reads it, also through a derived one, and everybody who wrote it", async () => {
    await vi.waitFor(() => expect(all(".row").length).toBeGreaterThan(0), PATIENCE);
    all(".row").find((row) => row.textContent!.startsWith("HomePage"))!.click();
    const open = () => all("button.users-of")[0];
    expect(open()).toBeDefined();
    open().click();
    expect(text(".users .state .value")).toEqual(["3"]);
    expect(text(".users section")[0]).toContain("Nobody since the panel was opened.");
    expect(text(".users section")[2]).toMatch(/Column.*A derived state.*Total/);
    count.value = 4;
    flushSync();
    await vi.waitFor(() => expect(text(".users .state .value")).toEqual(["4"]), PATIENCE);
    await vi.waitFor(() => expect(text(".users section")[0]).toContain("page.ts:7"), PATIENCE);
    button("Back").click();
    expect(text(".users")).toEqual([]);
    expect(text(".details h2")).toEqual(["HomePage"]);
  });
});
