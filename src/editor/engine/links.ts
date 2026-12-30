import type { Mark, MarkType, ResolvedPos } from "prosemirror-model";
import { TextSelection, type EditorState as EngineState, type Transaction } from "prosemirror-state";
import type { LinkInfo } from "../state/engine-contract.ts";

/** Where the link at the cursor begins and ends. */
const rangeOf = ($pos: ResolvedPos, type: MarkType): { mark: Mark; from: number; to: number } | null => {
  const { parent } = $pos;
  const at = $pos.parent.childAfter($pos.parentOffset).node && type.isInSet($pos.parent.childAfter($pos.parentOffset).node!.marks) ? $pos.index() : $pos.index() - 1;
  const mark = at >= 0 && at < parent.childCount ? type.isInSet(parent.child(at).marks) : undefined;
  if (!mark) return null;
  let [first, last] = [at, at];
  while (first > 0 && mark.isInSet(parent.child(first - 1).marks)) first--;
  while (last < parent.childCount - 1 && mark.isInSet(parent.child(last + 1).marks)) last++;
  let from = $pos.start();
  for (let i = 0; i < first; i++) from += parent.child(i).nodeSize;
  let to = from;
  for (let i = first; i <= last; i++) to += parent.child(i).nodeSize;
  return { mark, from, to };
};

export const linkAt = ({ selection, doc, schema }: EngineState): LinkInfo => {
  const { link } = schema.marks;
  const range = link && rangeOf(selection.$from, link);
  const [from, to] = range && selection.to <= range.to ? [range.from, range.to] : [selection.from, selection.to];
  const text = doc.textBetween(from, to, " ");
  return range && selection.to <= range.to ? { href: range.mark.attrs.href, ...(range.mark.attrs.title && { title: range.mark.attrs.title }), text } : { href: "", text };
};
export const linkTransaction = (state: EngineState, href: string | null, text?: string): Transaction | null => {
  const { link } = state.schema.marks;
  if (!link) return null;
  const { selection, tr } = state;
  const range = rangeOf(selection.$from, link);
  const [from, to] = range && selection.to <= range.to ? [range.from, range.to] : [selection.from, selection.to];
  if (href === null) return from === to ? null : tr.removeMark(from, to, link);
  const mark = link.create({ href });
  const words = text?.trim();
  if (from === to || (words && words !== state.doc.textBetween(from, to, " "))) {
    const marks = mark.addToSet(state.doc.resolve(from).marksAcross(state.doc.resolve(to)) ?? []);
    tr.replaceWith(from, to, state.schema.text(words || href, marks));
    return tr.setSelection(TextSelection.create(tr.doc, from + (words || href).length)).removeStoredMark(link);
  }
  return tr.removeMark(from, to, link).addMark(from, to, mark);
};
