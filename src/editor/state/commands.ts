import type { EditorFeatures } from "../document/features.ts";
import { has, levelsOf } from "../document/features.ts";
import type { EditorHeadingLevel, EditorMarkName } from "../document/nodes.ts";

export type EditorHeadingCommand = `heading${EditorHeadingLevel}`;
/** What a button of a toolbar can do. `clear` takes every look away, and `indent` moves an item of a list one level deeper. */
export type EditorCommand =
  | EditorMarkName | "link" | "paragraph" | EditorHeadingCommand | "quote" | "bulletList" | "numberedList" | "taskList" | "codeBlock" | "divider" | "picture" | "table" | "indent" | "outdent" | "clear" | "undo" | "redo";

/** The parts of a toolbar in their usual order. "|" is a line between two groups. */
export type EditorToolbarItem = EditorCommand | "blockType" | "|";
export const DEFAULT_TOOLBAR: readonly EditorToolbarItem[] = [
  "undo", "redo", "|", "blockType", "|", "bold", "italic", "underline", "strike", "code", "link", "|", "bulletList", "numberedList", "taskList", "outdent", "indent", "|", "quote", "codeBlock", "divider", "picture", "table",
];

export const levelOf = (command: string): EditorHeadingLevel | undefined => (/^heading[1-6]$/.test(command) ? Number(command[7]) as EditorHeadingLevel : undefined);
/** false for everything that `features` switches off. */
export const isOffered = (command: EditorToolbarItem, features: EditorFeatures): boolean => {
  const level = levelOf(command);
  if (level) return levelsOf(features).includes(level);
  switch (command) {
    case "paragraph": case "undo": case "redo": case "clear": case "|": return true;
    case "blockType": return levelsOf(features).length > 0;
    case "indent": case "outdent": return has(features, "bulletList") || has(features, "numberedList") || has(features, "taskList");
    default: return has(features, command as Exclude<keyof EditorFeatures, "heading">);
  }
};
