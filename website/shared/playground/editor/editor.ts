import { autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap } from "@codemirror/autocomplete";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { typescriptLanguage } from "@codemirror/lang-javascript";
import { bracketMatching, indentOnInput } from "@codemirror/language";
import { Compartment, EditorState, StateEffect, StateField } from "@codemirror/state";
import { Decoration, EditorView, drawSelection, keymap, lineNumbers, type DecorationSet } from "@codemirror/view";
import type { Editor, EditorOptions } from "../playground.ts";
import type { Problem } from "../compile/syntax.ts";
import { completeNames } from "./completion.ts";
import { editorLook } from "./look.ts";
import type { Names } from "./names.ts";

const showProblems = StateEffect.define<readonly Problem[]>();
const wrongLine = Decoration.line({ class: "cm-problem" });

/** The lines with a problem. The mark is gone as soon as somebody changes something. */
const problemLines = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update: (lines, transaction) => {
    for (const effect of transaction.effects) if (effect.is(showProblems)) {
      const { doc } = transaction.state;
      const numbers = new Set(effect.value.flatMap(({ line }) => (line && line <= doc.lines ? [line] : [])));
      return Decoration.set([...numbers].sort((a, b) => a - b).map((number) => wrongLine.range(doc.line(number).from)));
    }
    return transaction.docChanged ? Decoration.none : lines;
  },
  provide: (field) => EditorView.decorations.from(field),
});

export const createEditor = ({ place, code, label, descriptionId, onChange, onRun }: EditorOptions): Editor => {
  const completion = new Compartment();
  const view = new EditorView({
    parent: place,
    state: EditorState.create({
      doc: code,
      extensions: [
        lineNumbers(), history(), drawSelection(), indentOnInput(), bracketMatching(), closeBrackets(), typescriptLanguage, problemLines, editorLook,
        // Lines are not wrapped: code keeps its shape, and scrolls sideways.
        completion.of([]),
        EditorState.tabSize.of(2),
        // Tab moves the text. Escape and then Tab leaves the editor, which the text below it says.
        keymap.of([{ key: "Mod-Enter", run: () => { onRun(); return true; } }, ...closeBracketsKeymap, ...completionKeymap, ...historyKeymap, ...defaultKeymap, indentWithTab]),
        EditorView.contentAttributes.of({ "aria-label": label, "aria-describedby": descriptionId, autocapitalize: "off", autocorrect: "off", spellcheck: "false", translate: "no" }),
        EditorView.updateListener.of((update) => { if (update.docChanged) onChange(update.state.doc.toString()); }),
      ],
    }),
  });

  return {
    setCode: (next) => {
      if (next !== view.state.doc.toString()) view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: next }, selection: { anchor: 0 }, scrollIntoView: true });
    },
    offer: (names: Names) => view.dispatch({ effects: completion.reconfigure(autocompletion({ override: [completeNames(names)], icons: false })) }),
    mark: (problems) => view.dispatch({ effects: showProblems.of(problems) }),
    goTo: ({ line = 1, column = 1 }) => {
      const { from, to } = view.state.doc.line(Math.min(line, view.state.doc.lines));
      const at = Math.min(from + column - 1, to);
      view.dispatch({ selection: { anchor: at }, effects: EditorView.scrollIntoView(at, { y: "center" }) });
      view.focus();
    },
    dispose: () => view.destroy(),
  };
};
