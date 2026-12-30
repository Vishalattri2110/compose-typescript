import { BasicToggleButton, BasicText, Column, Modifier } from "compose-typescript";
import {
  BasicEditor, BasicToolbar, documentFromMarkdown, rememberEditorState,
  type EditorCommand, type EditorState,
} from "compose-typescript/editor";

// On a page, do this in load(). Then the browser downloads no parser.
const start = documentFromMarkdown(`
### Water for the balcony

Once a day is enough, **early in the morning**.

- [x] Tomatoes
- [ ] Basil
`);

const Toggle = (text: EditorState, command: EditorCommand, label: string) => {
  const look = Modifier.padding({ horizontal: 10, vertical: 6 }).border(1, "gray");
  BasicToggleButton(
    {
      checked: text.isActive(command), onCheckedChange: () => text.run(command),
      modifier: look.checked((m) => m.background("gold").color("black")),
    },
    () => BasicText(label),
  );
};

const Notes = () => {
  const text = rememberEditorState({ initial: start });
  Column({ modifier: Modifier.fillMaxWidth() }, () => {
    BasicToolbar({ label: "Formatting" }, () => {
      Toggle(text, "bold", "Bold");
      Toggle(text, "heading3", "Heading");
      Toggle(text, "taskList", "Tasks");
    });
    BasicEditor({
      state: text, label: "Notes",
      textModifier: Modifier.padding(12).border(1, "gray"),
    });
  });
};
export default Notes;
