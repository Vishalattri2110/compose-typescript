import { DisposableEffect } from "../../runtime/effects.ts";
import { rememberSaveable } from "../../saveable/remember-saveable.ts";
import type { Saver } from "../../saveable/saver.ts";
import { type EditorDocument } from "../document/nodes.ts";
import { readDocument } from "../document/read-document.ts";
import { writeDocument } from "../document/write-document.ts";
import { EditorState } from "./editor-state.ts";

export interface RememberEditorStateOptions {
  /** What the editor begins with. It counts once: `state.open()` and `state.replace()` change the text later. */
  initial?: EditorDocument;
  /** Keeps the text through a reload, and for when people come back with the back button. It lies in the browser and is not encrypted. */
  saveable?: boolean;
}
const saver: Saver<EditorState, string> = { save: (state) => writeDocument(state.document), restore: (saved) => new EditorState(readDocument(saved).document) };
const none: Saver<EditorState, string> = { save: () => undefined, restore: () => undefined };

/**
 * The state of an editor, for as long as this composable is shown:
 *
 *   const text = rememberEditorState({ initial: data.article });
 *   Editor({ state: text, label: "Article" });
 *   Button({ onClick: () => vm.save(writeDocument(text.document)) }, () => Text("Save"));
 *
 * For a field of a form, give the editor the `value` of the field instead. In a ViewModel, use `new EditorState()`.
 */
export const rememberEditorState = ({ initial, saveable = false }: RememberEditorStateOptions = {}): EditorState => {
  const state = rememberSaveable(() => new EditorState(initial), { saver: saveable ? saver : none });
  DisposableEffect(state, () => () => state.dispose());
  return state;
};
