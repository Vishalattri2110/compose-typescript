import { Element, Modifier } from "../../framework.ts";
import { LocalEditor, rememberEditorLinkForm, rememberEditorPictureForm } from "../../editor/index.ts";
import { Button } from "../button/button.ts";
import { DialogActions, DialogContent, DialogTitle } from "../dialog/dialog-parts.ts";
import { Dialog } from "../dialog/dialog.ts";
import { TextField } from "../text-field/text-field.ts";
import { Typography } from "../typography/typography.ts";

/** Asks for the address of a link. */
export const EditorLinkDialog = ({ schemes }: { schemes?: readonly string[] }): void => {
  const { state, words } = LocalEditor.current;
  const form = rememberEditorLinkForm(state, schemes);
  Dialog({ open: form.isOpen, onDismissRequest: form.dismiss, maxWidth: "xs", fullWidth: true }, () => {
    DialogTitle(words.linkDialog);
    DialogContent(() => {
      TextField({ label: words.linkAddress, value: form.address, onValueChange: form.onAddressChange, inputMode: "url", autocomplete: "off", error: form.isWrong ? words.linkWrong : null, autofocus: true, onSubmit: form.apply, fullWidth: true, margin: "dense" });
      TextField({ label: words.linkText, value: form.text, onValueChange: form.onTextChange, autocomplete: "off", onSubmit: form.apply, fullWidth: true, margin: "dense" });
    });
    DialogActions(() => {
      if (form.hasLink) Button({ onClick: form.remove, modifier: Modifier.css({ "margin-inline-end": "auto" }) }, () => Typography(words.removeLink));
      Button({ onClick: form.dismiss }, () => Typography(words.cancel));
      Button({ onClick: form.apply }, () => Typography(words.apply));
    });
  });
};
/** Asks what is in a picture. */
export const EditorPictureDialog = (): void => {
  const { state, words } = LocalEditor.current;
  const form = rememberEditorPictureForm(state);
  Dialog({ open: form.isOpen, onDismissRequest: form.dismiss, maxWidth: "xs", fullWidth: true }, () => {
    DialogTitle(words.pictureDialog);
    DialogContent(() => {
      if (form.src) Element("img", { attrs: { src: form.src, alt: form.description }, modifier: Modifier.css({ display: "block", "max-width": "100%", "max-height": "200px", "object-fit": "contain", margin: "0 auto 8px" }) });
      TextField({ label: words.pictureDescription, helperText: words.pictureHelp, value: form.description, onValueChange: form.onDescriptionChange, autocomplete: "off", autofocus: true, onSubmit: form.apply, fullWidth: true, margin: "dense" });
    });
    DialogActions(() => {
      Button({ onClick: form.dismiss }, () => Typography(words.cancel));
      Button({ onClick: form.apply }, () => Typography(words.apply));
    });
  });
};
