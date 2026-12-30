import { BasicEditorContent, readDocument } from "compose-typescript/editor";

// What a database has given back.
const saved = `{
  "type": "document", "version": 1,
  "children": [
    { "type": "paragraph", "children": [
      { "type": "text", "text": "Saved " },
      { "type": "text", "text": "yesterday", "marks": [{ "type": "bold" }] },
      { "type": "text", "text": ", with a link that is " },
      { "type": "text", "text": "not allowed",
        "marks": [{ "type": "link", "href": "javascript:alert(1)" }] }
    ] },
    { "type": "code", "text": "nothing(\\"runs\\")" }
  ]
}`;

const { document } = readDocument(saved);

const Saved = () => BasicEditorContent(document);
export default Saved;
