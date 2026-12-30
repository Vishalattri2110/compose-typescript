import { flushSync, mutableStateOf, type Content, type MutableState } from "../src/framework.ts";
import { closePages, showPage } from "./markdown-page.ts";
import { loadEngine } from "../src/editor/field/load-engine.ts";
import { documentFromMarkdown, documentToMarkdown, type EditorDocument, type EditorState } from "../src/editor/index.ts";

export const article = (markdown: string): EditorDocument => documentFromMarkdown(markdown);
export const markdownOf = (state: EditorState): string => documentToMarkdown(state.document);
/** Shows it, and waits until the engine is there. */
export const showEditor = async (content: Content, html?: string): Promise<HTMLElement> => {
  await loadEngine();
  const page = showPage(content, html);
  await settle();
  return page;
};
export const settle = async (): Promise<void> => {
  for (let i = 0; i < 4; i++) {
    flushSync();
    await new Promise((resolve) => setTimeout(resolve));
  }
};
export const textbox = (page: HTMLElement): HTMLElement => page.querySelector<HTMLElement>("[role=textbox]")!;
export const paste = (page: HTMLElement, data: Record<string, string>, files: File[] = []): void => {
  const event = Object.assign(new Event("paste", { bubbles: true, cancelable: true }), { clipboardData: { getData: (type: string) => data[type] ?? "", files, types: Object.keys(data) } });
  textbox(page).dispatchEvent(event);
};
export const stateOf = <T>(value: T): MutableState<T> => mutableStateOf(value);
export { closePages };
