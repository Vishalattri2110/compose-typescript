import { redo, redoDepth, undo, undoDepth } from "prosemirror-history";
import { lift, setBlockType, toggleMark, wrapIn } from "prosemirror-commands";
import type { MarkType, Node, NodeType, ResolvedPos, Schema } from "prosemirror-model";
import { liftListItem, sinkListItem, wrapInList } from "prosemirror-schema-list";
import { NodeSelection, TextSelection, type Command, type EditorState as EngineState, type Transaction } from "prosemirror-state";
import type { EditorListKind } from "../document/nodes.ts";
import { levelOf, type EditorCommand } from "../state/commands.ts";
import type { CommandStatus } from "../state/engine-contract.ts";

const MARKS = new Set<string>(["bold", "italic", "underline", "strike", "code", "link"]);
const LISTS: Partial<Record<EditorCommand, EditorListKind>> = { bulletList: "bullet", numberedList: "number", taskList: "task" };

/** The nearest one around the selection. */
export const around = ({ $from }: { $from: ResolvedPos }, type: NodeType | undefined): { node: Node; pos: number; depth: number } | null => {
  for (let depth = $from.depth; type && depth > 0; depth--) if ($from.node(depth).type === type) return { node: $from.node(depth), pos: $from.before(depth), depth };
  return null;
};
const isMarkActive = ({ doc, selection, storedMarks }: EngineState, type: MarkType): boolean => {
  const { from, to, empty, $from } = selection;
  if (empty) return Boolean(type.isInSet(storedMarks ?? $from.marks()));
  // As toggleMark() sees it: on when everything that can have it has it.
  let [some, all] = [false, true];
  doc.nodesBetween(from, to, (node, pos, parent) => {
    if (!node.isText || !parent?.type.allowsMarkType(type)) return;
    // Spaces at the ends of a selection get no mark.
    const text = node.text!.slice(Math.max(0, from - pos), to - pos);
    if (!text.trim()) return;
    some = true;
    all &&= Boolean(type.isInSet(node.marks));
  });
  return some && all;
};
const allBlocks = ({ doc, selection }: EngineState, test: (node: Node) => boolean): boolean => {
  let [some, all] = [false, true];
  doc.nodesBetween(selection.from, selection.to, (node) => {
    if (!node.isTextblock) return true;
    some = true;
    all &&= test(node);
    return false;
  });
  return some && all;
};

/** Every item of a list of tasks has a box, and no other item has one. */
const setKind = (tr: Transaction, pos: number, kind: EditorListKind): Transaction => {
  const list = tr.doc.nodeAt(pos)!;
  tr.setNodeMarkup(pos, null, { kind, start: 1 });
  list.forEach((item, offset) => {
    if ((item.attrs.isChecked !== null) !== (kind === "task")) tr.setNodeMarkup(pos + 1 + offset, null, { isChecked: kind === "task" ? false : null });
  });
  return tr;
};
const toggleList = (kind: EditorListKind): Command => (state, dispatch, view) => {
  const { list, item } = state.schema.nodes;
  const inside = around(state.selection, list);
  if (inside?.node.attrs.kind === kind) return liftListItem(item)(state, dispatch, view);
  if (inside) {
    dispatch?.(setKind(state.tr, inside.pos, kind).scrollIntoView());
    return true;
  }
  return wrapInList(list, { kind })(state, dispatch && ((tr) => {
    const made = around(tr.selection, list);
    dispatch(made ? setKind(tr, made.pos, kind).scrollIntoView() : tr);
  }), view);
};
const toggleBlock = (type: NodeType, attrs?: Record<string, unknown>): Command => (state, dispatch, view) => {
  const isOn = allBlocks(state, (node) => node.hasMarkup(type, attrs ? { ...node.attrs, ...attrs } : node.attrs));
  return isOn ? setBlockType(state.schema.nodes.paragraph)(state, dispatch, view) : setBlockType(type, attrs)(state, dispatch, view);
};
const toggleQuote: Command = (state, dispatch, view) => {
  const { quote } = state.schema.nodes;
  const inside = around(state.selection, quote);
  if (!inside) return wrapIn(quote)(state, dispatch, view);
  // All that the quote holds, not only the paragraph with the cursor.
  const range = state.doc.resolve(inside.pos + 1).blockRange(state.doc.resolve(inside.pos + inside.node.nodeSize - 1));
  if (!range) return lift(state, dispatch);
  dispatch?.(state.tr.lift(range, range.depth - 1).scrollIntoView());
  return true;
};
/** Puts a block behind the one with the cursor, or in its place when that is empty, and the cursor behind it. */
export const insertBlock = (node: Node): Command => (state, dispatch) => {
  const { $from, $to } = state.selection;
  let depth = $to.depth;
  while (depth > 0 && !$to.node(depth - 1).canReplaceWith($to.index(depth - 1), $to.index(depth - 1), node.type)) depth--;
  if (!depth && $to.depth) return false;
  if (!dispatch) return true;
  const tr = state.tr;
  const isEmptyLine = $from.parent === $to.parent && $from.parent.isTextblock && !$from.parent.content.size && $from.depth === depth;
  const at = $to.depth ? $to.after(depth) : state.selection.to;
  if (isEmptyLine) tr.replaceWith($to.before(depth), at, node);
  else tr.insert(at, node);
  const end = tr.mapping.map(at);
  if (!tr.doc.resolve(end).nodeAfter) tr.insert(end, state.schema.nodes.paragraph.create());
  const next = tr.doc.resolve(end);
  tr.setSelection(next.nodeAfter?.isTextblock ? TextSelection.create(tr.doc, end + 1) : TextSelection.near(next));
  dispatch(tr.scrollIntoView());
  return true;
};
const clear: Command = (state, dispatch) => {
  const { from, to, empty } = state.selection;
  const { paragraph, codeBlock: code } = state.schema.nodes;
  const tr = state.tr;
  if (empty) tr.setStoredMarks([]);
  else tr.removeMark(from, to);
  state.doc.nodesBetween(from, to, (node, pos) => {
    if (!node.isTextblock) return true;
    if (node.type !== paragraph && node.type !== code) tr.setNodeMarkup(pos, paragraph);
    return false;
  });
  const isChange = tr.docChanged || Boolean(empty && (state.storedMarks ?? state.selection.$from.marks()).length);
  if (isChange) dispatch?.(tr);
  return isChange;
};

/** undefined for what the schema does not have, and for what opens a dialog. */
export const commandFor = (schema: Schema, name: EditorCommand): Command | undefined => {
  const { nodes, marks } = schema;
  const kind = LISTS[name];
  if (kind) return nodes.list && toggleList(kind);
  if (MARKS.has(name)) return marks[name] && toggleMark(marks[name], null, { removeWhenPresent: false, includeWhitespace: false });
  const level = levelOf(name);
  if (level) return nodes.heading && toggleBlock(nodes.heading, { level });
  switch (name) {
    case "paragraph": return setBlockType(nodes.paragraph);
    case "quote": return nodes.quote && toggleQuote;
    case "codeBlock": return nodes.codeBlock && toggleBlock(nodes.codeBlock);
    case "divider": return nodes.divider && insertBlock(nodes.divider.create());
    case "indent": return nodes.item && sinkListItem(nodes.item);
    case "outdent": return nodes.item && liftListItem(nodes.item);
    case "clear": return clear;
    case "undo": return undo;
    case "redo": return redo;
    default: return undefined;
  }
};
const isActive = (state: EngineState, name: EditorCommand): boolean => {
  const { nodes, marks } = state.schema;
  if (MARKS.has(name)) return isMarkActive(state, marks[name]);
  const kind = LISTS[name];
  if (kind) return around(state.selection, nodes.list)?.node.attrs.kind === kind;
  const level = levelOf(name);
  if (level) return allBlocks(state, (node) => node.type === nodes.heading && node.attrs.level === level);
  switch (name) {
    case "paragraph": return allBlocks(state, (node) => node.type === nodes.paragraph);
    case "quote": return around(state.selection, nodes.quote) !== null;
    case "codeBlock": return allBlocks(state, (node) => node.type === nodes.codeBlock);
    case "picture": return state.selection instanceof NodeSelection && state.selection.node.type === nodes.picture;
    default: return false;
  }
};
export const statusOf = (state: EngineState, name: EditorCommand): CommandStatus => {
  if (name === "undo" || name === "redo") return { isActive: false, isEnabled: (name === "undo" ? undoDepth(state) : redoDepth(state)) > 0 };
  const command = commandFor(state.schema, name);
  if (!command) return { isActive: false, isEnabled: false };
  const active = isActive(state, name);
  return { isActive: active, isEnabled: active || command(state) };
};
