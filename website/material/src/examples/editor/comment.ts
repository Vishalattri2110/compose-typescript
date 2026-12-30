import {
  Arrangement, Column, Form, rememberFormState, Rules,
} from "compose-typescript";
import { documentToText, EditorRules, readDocument } from "compose-typescript/editor";
import { Button, Typography } from "compose-typescript/material";
import { Editor } from "compose-typescript/material/editor";

const TOO_LONG = "Please keep it below 200 letters.";

const Comment = () => {
  const form = rememberFormState({
    initial: { comment: "" },
    rules: {
      comment: [
        Rules.required("Write something first."),
        EditorRules.length({ max: 200 }, TOO_LONG),
      ],
    },
    onSubmit: async ({ comment }) => {
      const { document } = readDocument(comment);
      alert(documentToText(document));
    },
  });
  Form({ state: form, label: "Comment" }, () => {
    Column({ verticalArrangement: Arrangement.spacedBy(12) }, () => {
      Editor({
        label: "Comment", ...form.field("comment"), maxLength: 200, minRows: 3,
        toolbar: ["bold", "italic", "link", "bulletList"],
        features: { heading: false, codeBlock: false, divider: false },
      });
      Button({ type: "submit", variant: "contained" }, () => Typography("Send"));
    });
  });
};
export default Comment;
