import { HighlightStyle, syntaxHighlighting, syntaxTree } from "@codemirror/language";
import { Decoration, EditorView, MatchDecorator, ViewPlugin, type DecorationSet, type ViewUpdate } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import { DocsColors, Type } from "../../theme.ts";

/** The colors of the code on all other pages. They are variables, so light and dark need nothing here. */
const colors = HighlightStyle.define([
  { tag: [tags.keyword, tags.modifier, tags.operatorKeyword, tags.self, tags.null, tags.bool], color: DocsColors.keyword },
  { tag: [tags.string, tags.special(tags.string), tags.regexp, tags.number], color: DocsColors.literal },
  { tag: tags.comment, color: DocsColors.comment, fontStyle: "italic" },
]);

const composable = Decoration.mark({ class: "cm-composable" });
const calls = new MatchDecorator({
  regexp: /(?<![.\w$])(?:[A-Z][\w$]*|remember(?:[A-Z]\w*)?|[a-z]\w*AsState)(?=[(<])/g,
  // Not in a text or a comment, and not `new Map()`.
  decoration: (_match, view, at) => {
    const node = syntaxTree(view.state).resolveInner(at, 1);
    return node.name === "VariableName" && !/NewExpression/.test(`${node.parent?.name}${node.parent?.parent?.name}`) ? composable : null;
  },
});
const composables = ViewPlugin.fromClass(class {
  decorations: DecorationSet;
  constructor(view: EditorView) { this.decorations = calls.createDeco(view); }
  update(update: ViewUpdate) { this.decorations = syntaxTree(update.startState) === syntaxTree(update.state) ? calls.updateDeco(update, this.decorations) : calls.createDeco(update.view); }
}, { decorations: (plugin) => plugin.decorations });

const line = `1px solid ${DocsColors.line}`;
const selected = `color-mix(in srgb, ${DocsColors.accent} 26%, transparent)`;
const look = EditorView.theme({
  "&": { height: "100%", color: DocsColors.codeText, backgroundColor: DocsColors.code, fontSize: Type.code.fontSize as string },
  "&.cm-focused": { outline: "none" },
  // Drawn on top, because the line numbers would hide an outline.
  "&.cm-focused::after": { content: '""', position: "absolute", inset: "0", border: `2px solid ${DocsColors.accent}`, pointerEvents: "none", zIndex: "250" },
  // Safari on a phone enlarges the page for everything smaller that somebody types into.
  "@media (pointer: coarse)": { "&": { fontSize: "16px" } },
  ".cm-scroller": { fontFamily: Type.code.fontFamily as string, lineHeight: "1.65", overflow: "auto" },
  ".cm-content": { padding: "12px 0", caretColor: DocsColors.codeText },
  ".cm-cursor": { borderLeftColor: DocsColors.codeText, borderLeftWidth: "2px" },
  ".cm-line": { padding: "0 16px 0 8px" },
  ".cm-gutters": { backgroundColor: DocsColors.code, color: DocsColors.comment, border: "0" },
  ".cm-lineNumbers .cm-gutterElement": { minWidth: "2.5em", padding: "0 6px 0 8px" },
  "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection": { backgroundColor: `${selected} !important` },
  ".cm-composable": { color: DocsColors.composable, fontWeight: "600" },
  ".cm-problem": { backgroundColor: `color-mix(in srgb, ${DocsColors.bad} 14%, transparent)`, boxShadow: `inset 3px 0 ${DocsColors.bad}` },
  "&.cm-focused .cm-matchingBracket": { backgroundColor: "transparent", outline: `1px solid ${DocsColors.comment}` },
  ".cm-tooltip": { backgroundColor: DocsColors.stage, color: DocsColors.text, border: line, borderRadius: "8px", overflow: "hidden", maxWidth: "min(28rem, calc(100vw - 24px))" },
  ".cm-tooltip.cm-tooltip-autocomplete > ul": { fontFamily: Type.code.fontFamily as string, maxHeight: "14rem" },
  ".cm-tooltip.cm-tooltip-autocomplete > ul > li": { padding: "4px 10px", lineHeight: "1.5" },
  ".cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]": { backgroundColor: selected, color: DocsColors.text },
  ".cm-completionDetail": { color: DocsColors.comment, fontStyle: "normal" },
  ".cm-completionMatchedText": { textDecoration: "none", fontWeight: "700" },
  ".cm-tooltip.cm-completionInfo": { padding: "8px 10px", fontFamily: "system-ui, sans-serif", lineHeight: "1.45" },
  ".cm-snippetField": { backgroundColor: `color-mix(in srgb, ${DocsColors.accent} 14%, transparent)` },
});

export const editorLook = [look, syntaxHighlighting(colors), composables];
