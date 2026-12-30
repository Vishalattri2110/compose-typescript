import { compositionLocalOf } from "../../runtime/composition-local.ts";
import type { EditorFeatures } from "../document/features.ts";
import { isOffered, type EditorToolbarItem } from "../state/commands.ts";
import type { EditorState } from "../state/editor-state.ts";
import type { EditorWords } from "../state/words.ts";

/** What the parts of a toolbar need to know about the editor that they belong to. */
export interface EditorContext {
  state: EditorState;
  words: EditorWords;
  features: EditorFeatures;
  /** false when it is switched off, or only for reading. */
  isEditable: boolean;
  /** Lets people choose files. Undefined when the editor takes no pictures. */
  pickPictures: (() => void) | undefined;
}
/** Set by the `Editor` of a design system around its toolbar, so a button of your own there finds the state. */
export const LocalEditor = compositionLocalOf<EditorContext>(() => {
  throw new Error("The parts of a toolbar have to be inside the `toolbar` of an Editor.");
});

/** Only what this editor has, without a line that nothing stands next to. */
export const toolbarItems = (items: readonly EditorToolbarItem[], { features, pickPictures }: Pick<EditorContext, "features" | "pickPictures">): EditorToolbarItem[] => {
  const offered = items.filter((item) => isOffered(item, features) && (item !== "picture" || pickPictures !== undefined) && item !== "table");
  return offered.filter((item, i) => item !== "|" || (i > 0 && i < offered.length - 1 && offered[i - 1] !== "|"));
};

const isApple = (): boolean => /Mac|iP(hone|[oa]d)/.test(navigator.platform);
const KEYS: Partial<Record<EditorToolbarItem, string>> = {
  bold: "B", italic: "I", underline: "U", strike: "⇧S", code: "E", link: "K", quote: "⇧B", bulletList: "⇧8", numberedList: "⇧7", taskList: "⇧9", codeBlock: "⌥C", undo: "Z", redo: "⇧Z", indent: "]", outdent: "[", clear: "\\",
  paragraph: "⌥0", heading1: "⌥1", heading2: "⌥2", heading3: "⌥3", heading4: "⌥4", heading5: "⌥5", heading6: "⌥6",
};
/** The keys of a command as people see them on their keyboard: "⇧⌘S" or "Ctrl+Shift+S". Not while composing, because a server does not know it. */
export const editorKeysOf = (command: EditorToolbarItem): string | undefined => {
  const keys = KEYS[command];
  if (!keys || typeof navigator === "undefined") return undefined;
  if (isApple()) return keys.length > 1 ? `${keys[0]}⌘${keys.slice(1)}` : `⌘${keys}`;
  return `Ctrl+${keys.replace("⇧", "Shift+").replace("⌥", "Alt+")}`;
};
