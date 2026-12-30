import {
  chainCommands, createParagraphNear, deleteSelection, exitCode, joinBackward, joinDown, joinForward, joinUp, liftEmptyBlock, newlineInCode, selectAll, selectNodeBackward, selectNodeForward, setBlockType, splitBlock,
} from "prosemirror-commands";
import { undoInputRule } from "prosemirror-inputrules";
import { keymap } from "prosemirror-keymap";
import type { Schema } from "prosemirror-model";
import { liftListItem, sinkListItem, splitListItem } from "prosemirror-schema-list";
import { NodeSelection, Selection, TextSelection, type Command, type Plugin } from "prosemirror-state";
import type { EditorCommand } from "../state/commands.ts";
import { around, insertBlock } from "./commands.ts";

const isMac = typeof navigator !== "undefined" && /Mac|iP(hone|[oa]d)/.test(navigator.platform);

/** Twice Enter at the end of a block of code leaves it. */
const leaveCode: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  const { codeBlock: code, paragraph } = state.schema.nodes;
  if (!empty || !code || $from.parent.type !== code || $from.parentOffset !== $from.parent.content.size || !/[^]\n$/.test($from.parent.textContent)) return false;
  if (dispatch) {
    const tr = state.tr.delete($from.pos - 1, $from.pos);
    const after = tr.selection.$from.after();
    tr.insert(after, paragraph.create());
    dispatch(tr.setSelection(TextSelection.create(tr.doc, after + 1)).scrollIntoView());
  }
  return true;
};
const beginCode: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  const { codeBlock: code, paragraph } = state.schema.nodes;
  const [, language] = /^```([\w+#.-]*)$/.exec($from.parent.textContent) ?? [];
  if (!empty || !code || $from.parent.type !== paragraph || language === undefined || $from.parentOffset !== $from.parent.content.size) return false;
  dispatch?.(state.tr.delete($from.start(), $from.pos).setBlockType($from.start(), $from.start(), code, { language: language || null }).scrollIntoView());
  return true;
};
/** At the start of a heading or of code, Backspace first takes the look away, and only then joins it with what is before. */
const plainFirst: Command = (state, dispatch, view) => {
  const { $from, empty } = state.selection;
  const { paragraph } = state.schema.nodes;
  if (!empty || $from.parentOffset || !$from.parent.isTextblock || $from.parent.type === paragraph) return false;
  return setBlockType(paragraph)(state, dispatch, view);
};
/** Above a picture, a divider, or code at the very beginning, and below one at the end, there is no line to go to. So one is made. */
const lineBeyond = (side: -1 | 1): Command => (state, dispatch, view) => {
  const { selection, doc, schema } = state;
  const edge = side < 0 ? doc.firstChild! : doc.lastChild!;
  if (edge.type === schema.nodes.paragraph || !(selection instanceof NodeSelection || selection.empty)) return false;
  const { $from, $to } = selection;
  const at = selection instanceof NodeSelection ? (side < 0 ? selection.from === 0 : selection.to === doc.content.size) : side < 0 ? $from.pos === Selection.atStart(doc).from : $to.pos === Selection.atEnd(doc).to;
  if (!at || (selection instanceof TextSelection && view && !view.endOfTextblock(side < 0 ? "up" : "down"))) return false;
  if (dispatch) {
    const pos = side < 0 ? 0 : doc.content.size;
    const tr = state.tr.insert(pos, schema.nodes.paragraph.create());
    dispatch(tr.setSelection(TextSelection.create(tr.doc, pos + 1)).scrollIntoView());
  }
  return true;
};
const toggleTask = (tell: (isChecked: boolean) => void): Command => (state, dispatch) => {
  const item = around(state.selection, state.schema.nodes.item);
  if (!item || item.node.attrs.isChecked === null) return false;
  const isChecked = !item.node.attrs.isChecked;
  if (dispatch) {
    dispatch(state.tr.setNodeMarkup(item.pos, null, { isChecked }));
    tell(isChecked);
  }
  return true;
};

export interface KeyActions {
  run: (command: EditorCommand) => boolean;
  /** Whether signs of Markdown count. */
  hasShortcuts: () => boolean;
  /** Escape was the last key, so Tab leaves the text whatever the cursor is in. */
  mayLeave: () => boolean;
  onTask: (isChecked: boolean) => void;
}

export const keyPlugins = (schema: Schema, { run, hasShortcuts, mayLeave, onTask }: KeyActions): Plugin[] => {
  const { nodes } = schema;
  const { item } = nodes;
  const lineBreak: Command = chainCommands(newlineInCode, (state, dispatch) => {
    dispatch?.(state.tr.replaceSelectionWith(nodes.lineBreak.create()).scrollIntoView());
    return true;
  });
  const does = (command: EditorCommand): Command => () => run(command);
  const own: Record<string, Command> = {
    "Mod-b": does("bold"), "Mod-i": does("italic"), "Mod-u": does("underline"), "Mod-Shift-s": does("strike"), "Mod-Shift-x": does("strike"), "Mod-e": does("code"), "Mod-k": does("link"),
    "Mod-Alt-0": does("paragraph"), ...Object.fromEntries([1, 2, 3, 4, 5, 6].map((level) => [`Mod-Alt-${level}`, does(`heading${level}` as EditorCommand)])),
    "Mod-Shift-7": does("numberedList"), "Mod-Shift-8": does("bulletList"), "Mod-Shift-9": does("taskList"), "Mod-Shift-b": does("quote"), "Mod-Alt-c": does("codeBlock"), "Mod-\\": does("clear"),
    "Mod-]": does("indent"), "Mod-[": does("outdent"), "Mod-z": does("undo"), "Mod-Shift-z": does("redo"), ...(!isMac && { "Mod-y": does("redo") }),
    // In a list, Tab moves an item one level. When it cannot go further, Tab leaves the text as everywhere, so nobody is held here.
    ...(item && {
      Tab: (state, dispatch, view) => !mayLeave() && sinkListItem(item)(state, dispatch, view),
      "Shift-Tab": (state, dispatch, view) => !mayLeave() && (around(state.selection, item)?.depth ?? 0) > 2 && liftListItem(item)(state, dispatch, view),
    } satisfies Record<string, Command>),
  };
  const enter: Command[] = [(...args) => hasShortcuts() && beginCode(...args), leaveCode, newlineInCode];
  if (item) enter.push((state, dispatch, view) => splitListItem(item, { isChecked: around(state.selection, item)?.node.attrs.isChecked === null ? null : false })(state, dispatch, view));
  const back = chainCommands(undoInputRule, deleteSelection, plainFirst, joinBackward, selectNodeBackward);
  const forward = chainCommands(deleteSelection, joinForward, selectNodeForward);
  const usual: Record<string, Command> = {
    Enter: chainCommands(...enter, (state, dispatch, view) => (state.selection instanceof NodeSelection ? insertBlock(nodes.paragraph.create())(state, dispatch, view) : false), createParagraphNear, liftEmptyBlock, splitBlock),
    "Mod-Enter": chainCommands(toggleTask(onTask), exitCode), "Shift-Enter": lineBreak,
    Backspace: back, "Mod-Backspace": back, "Shift-Backspace": back, Delete: forward, "Mod-Delete": forward,
    "Alt-ArrowUp": joinUp, "Alt-ArrowDown": joinDown, "Mod-a": selectAll,
    ArrowUp: lineBeyond(-1), ArrowLeft: (...args) => args[0].selection instanceof NodeSelection && lineBeyond(-1)(...args), ArrowDown: lineBeyond(1), ArrowRight: (...args) => args[0].selection instanceof NodeSelection && lineBeyond(1)(...args),
    ...(isMac && { "Ctrl-h": back, "Alt-Backspace": back, "Ctrl-d": forward, "Ctrl-Alt-Backspace": forward, "Alt-Delete": forward, "Alt-d": forward }),
  };
  return [keymap(own), keymap(usual)];
};
