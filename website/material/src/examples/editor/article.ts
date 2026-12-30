import { documentFromMarkdown, rememberEditorState } from "compose-typescript/editor";
import { Editor } from "compose-typescript/material/editor";

// On a page, do this in load(). Then the browser downloads no parser.
const start = documentFromMarkdown(`
## Bread without kneading

It takes **a night**, but only *five minutes* of work.
Read [more](https://example.com).

- [x] Mix flour, water, salt, and a little yeast
- [ ] Wait until the next day

> The dough is ready when it has doubled.
`);

const Recipe = () => {
  const text = rememberEditorState({ initial: start });
  Editor({ state: text, label: "Recipe", features: { heading: [2, 3] } });
};
export default Recipe;
