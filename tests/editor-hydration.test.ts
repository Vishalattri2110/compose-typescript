import { afterEach, expect, it, vi } from "vitest";
import { BasicEditor, EditorState } from "../src/editor/index.ts";
import { Editor as MaterialEditor } from "../src/material/editor/index.ts";
import { Editor } from "../src/ui/editor/index.ts";
import { article, closePages, settle } from "./editor-page.ts";
import { exported, showPage } from "./markdown-page.ts";

const engine = vi.hoisted(() => ({ fails: false }));
// A connection that is so slow that the engine never arrives, or that breaks.
vi.mock("../src/editor/field/load-engine.ts", () => ({ loadedEngine: () => null, loadEngine: () => (engine.fails ? Promise.reject(new Error("offline")) : new Promise(() => {})), preloadEditor: async () => {} }));
afterEach(closePages);

const TEXT = "# Title\n\na **b** `c` [d](https://example.com)\\\ne\n\n- one\n\n* [x] done\n\n```ts\nx\n```\n\n| a |\n| --- |\n| 1 |";
it.each([["BasicEditor", BasicEditor], ["Compose UI", Editor], ["Compose Material", MaterialEditor]] as const)("%s takes over exported HTML without changing it", (_, AnyEditor) => {
  const Page = () => AnyEditor({ state: new EditorState(article(TEXT)), label: "Text", name: "body", placeholder: "Write", required: true });
  const { html } = exported(Page);
  const other = document.createElement("div");
  other.innerHTML = html;
  // The group of buttons makes itself one stop for Tab, and names of keys are only known in a browser.
  const plain = (box: HTMLElement) => box.innerHTML.replace(/ tabindex="-?\d"/g, "").replace(/(<noscript>).*?(<\/noscript>)/s, "$1$2").replace(/ (checked|disabled)=""/g, "").replace(/ style="[^"]*"/g, "");
  expect(plain(showPage(Page, html))).toBe(plain(other));
});
it("shows the text and a way to try again when the engine cannot be downloaded", async () => {
  engine.fails = true;
  const page = showPage(() => BasicEditor({ state: new EditorState(article(TEXT)), label: "Text" }));
  await settle();
  expect(page.querySelector("[role=alert]")!.textContent).toBe("The editor could not be loaded. Try again");
  expect(page.querySelector("[role=textbox]")!.textContent).toContain("Title");
});
