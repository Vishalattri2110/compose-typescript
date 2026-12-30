import { InputRule, inputRules } from "prosemirror-inputrules";
import { findWrapping } from "prosemirror-transform";
import type { MarkType, Schema } from "prosemirror-model";
import { TextSelection, type Plugin } from "prosemirror-state";
import { isAllowedAddress } from "../../markdown/content/safe-addresses.ts";
import type { EditorListKind } from "../document/nodes.ts";
import { around } from "./commands.ts";

/** `**bold**`: the signs go away when the last one is typed. */
const markRule = (pattern: RegExp, type: MarkType): InputRule => new InputRule(pattern, (state, match, start, end) => {
  const [, before, sign, words] = match;
  const from = start + before.length;
  if (state.doc.rangeHasMark(from, end, state.schema.marks.code ?? type)) return null;
  const tr = state.tr;
  // Of the sign at the end, the last letter is not in the text yet.
  tr.delete(from + sign.length + words.length, end).delete(from, from + sign.length);
  return tr.addMark(from, from + words.length, type.create()).removeStoredMark(type);
}, { inCodeMark: false });

/** Signs at the start of a line, as in Markdown. Backspace directly after one takes it back. */
export const shortcutPlugin = (schema: Schema, onUse: (command: string) => void): Plugin => {
  const { nodes, marks } = schema;
  const rules: InputRule[] = [];
  const told = (rule: InputRule | null) => { if (rule) rules.push(rule); };

  const atStart = (pattern: RegExp, make: (match: RegExpMatchArray) => { type: "heading" | "codeBlock"; attrs: Record<string, unknown> } | null) => new InputRule(pattern, (state, match, start, end) => {
    const wanted = make(match);
    const $start = state.doc.resolve(start);
    const type = wanted && nodes[wanted.type];
    if (!type || $start.parent.type === type || !$start.node(-1).canReplaceWith($start.index(-1), $start.indexAfter(-1), type)) return null;
    onUse(wanted.type === "heading" ? `heading${wanted.attrs.level}` : "codeBlock");
    return state.tr.delete(start, end).setBlockType(start, start, type, wanted.attrs);
  });
  const wrap = (pattern: RegExp, make: (match: RegExpMatchArray) => { kind: EditorListKind; start?: number } | null) => new InputRule(pattern, (state, match, start, end) => {
    const wanted = make(match);
    const type = wanted ? nodes.list : nodes.quote;
    if (!type) return null;
    const tr = state.tr.delete(start, end);
    const range = tr.doc.resolve(start).blockRange();
    const wrapping = range && findWrapping(range, type, wanted ? { kind: wanted.kind, start: wanted.start ?? 1 } : null);
    if (!wrapping) return null;
    tr.wrap(range, wrapping);
    if (wanted?.kind === "task") {
      const item = around(tr.selection, nodes.item);
      if (item) tr.setNodeMarkup(item.pos, null, { isChecked: match[1]?.toLowerCase() === "x" });
    }
    onUse(wanted ? { bullet: "bulletList", number: "numberedList", task: "taskList" }[wanted.kind] : "quote");
    return tr;
  });

  if (nodes.heading) told(atStart(/^(#{1,6})\s$/, ([, signs]) => (levels(schema).includes(signs.length) ? { type: "heading", attrs: { level: signs.length } } : null)));
  if (nodes.codeBlock) told(atStart(/^```([\w+#.-]*)\s$/, ([, language]) => ({ type: "codeBlock", attrs: { language: language || null } })));
  if (nodes.quote) told(wrap(/^>\s$/, () => null));
  if (nodes.list) {
    // "[ ] " in an item that has just been made turns its list into one of tasks.
    told(new InputRule(/^\[( |x|X)?\]\s$/, (state, match, start, end) => {
      const list = around(state.selection, nodes.list);
      const item = around(state.selection, nodes.item);
      if (!list || !item || list.node.attrs.kind !== "bullet" || state.selection.$from.depth !== item.depth + 1 || state.selection.$from.index(item.depth) !== 0) return null;
      const tr = state.tr.delete(start, end).setNodeMarkup(list.pos, null, { kind: "task", start: 1 });
      list.node.forEach((_, offset) => { tr.setNodeMarkup(list.pos + 1 + offset, null, { isChecked: list.pos + 1 + offset === item.pos && match[1]?.toLowerCase() === "x" }); });
      onUse("taskList");
      return tr;
    }));
    told(wrap(/^\[( |x|X)?\]\s$/, () => ({ kind: "task" })));
    told(wrap(/^[-+*]\s$/, () => ({ kind: "bullet" })));
    told(wrap(/^(\d{1,9})[.)]\s$/, ([, start]) => ({ kind: "number", start: Number(start) })));
  }
  if (nodes.divider) {
    // Phones and Macs make one long line of two short ones.
    told(new InputRule(/^(?:---|—-|–-|___|\*\*\*)$/, (state, _, start, end) => {
      const $start = state.doc.resolve(start);
      if ($start.parent.type !== nodes.paragraph) return null;
      const tr = state.tr.delete(start, end);
      const at = tr.doc.resolve(start).before();
      tr.insert(at, nodes.divider.create());
      onUse("divider");
      return tr.setSelection(TextSelection.create(tr.doc, at + 2));
    }));
  }

  const word = "[^\\s*_~`](?:[^*_~`]*[^\\s*_~`])?";
  if (marks.bold) told(markRule(new RegExp(`(^|[\\s(\\["'“‘])(\\*\\*|__)(${word})\\2$`), marks.bold));
  if (marks.italic) told(markRule(new RegExp(`(^|[\\s(\\["'“‘])([*_])(${word})\\2$`), marks.italic));
  if (marks.strike) told(markRule(new RegExp(`(^|[\\s(\\["'“‘])(~~)(${word})\\2$`), marks.strike));
  if (marks.code) told(markRule(/(^|[\s(["'“‘])(`)([^`]+)`$/, marks.code));
  if (marks.link) {
    told(new InputRule(/(?:^|[\s(])(https?:\/\/[^\s<>"]+)\s$/, (state, match, start, end, text) => {
      const address = withoutEnding(match[1]);
      const from = start + match[0].indexOf(match[1]);
      const to = from + address.length;
      if (!isAllowedAddress(address, ["http", "https"]) || address.length < 11 || state.doc.rangeHasMark(from, to, marks.link)) return null;
      return state.tr.insertText(text, end).addMark(from, to, marks.link.create({ href: address })).removeStoredMark(marks.link);
    }, { inCodeMark: false }));
  }
  return inputRules({ rules });
};
/** The dot, comma, or bracket after an address belongs to the sentence. */
export const withoutEnding = (address: string): string => {
  const end = address.includes("(") ? /[?!.,:;'"*_~]+$/ : /[?!.,:;'"*_~)]+$/;
  return address.replace(end, "");
};
const levels = (schema: Schema): number[] => (schema.nodes.heading.spec.parseDOM ?? []).map(({ attrs }) => (attrs as { level: number }).level);
