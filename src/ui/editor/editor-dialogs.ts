import { Arrangement, Column, Element, Modifier, Row } from "../../framework.ts";
import { LocalEditor, rememberEditorLinkForm, rememberEditorPictureForm } from "../../editor/index.ts";
import { Button } from "../button/button.ts";
import { TextField } from "../form/text-field.ts";
import { Dialog } from "../overlay/dialog.ts";
import { Text } from "../text/text.ts";
import { Shapes, Spacing, Typography } from "../theme/theme.ts";

const actions = { modifier: Modifier.fillMaxWidth(), wrap: true, horizontalArrangement: Arrangement.spacedBy(Spacing.small, Arrangement.End) } as const;

/** Asks for the address of a link. */
export const EditorLinkDialog = ({ schemes }: { schemes?: readonly string[] }): void => {
  const { state, words } = LocalEditor.current;
  const form = rememberEditorLinkForm(state, schemes);
  Dialog({ open: form.isOpen, onDismissRequest: form.dismiss, label: words.linkDialog, modifier: Modifier.width("min(440px, calc(100vw - 32px))") }, () => {
    Column({ modifier: Modifier.fillMaxWidth(), verticalArrangement: Arrangement.spacedBy(Spacing.large) }, () => {
      Text(words.linkDialog, { as: "h2", style: Typography.title });
      TextField({ label: words.linkAddress, value: form.address, onValueChange: form.onAddressChange, inputMode: "url", autocomplete: "off", placeholder: "https://", error: form.isWrong ? words.linkWrong : null, autofocus: true, onSubmit: form.apply });
      TextField({ label: words.linkText, value: form.text, onValueChange: form.onTextChange, autocomplete: "off", onSubmit: form.apply });
      Row(actions, () => {
        if (form.hasLink) Button({ variant: "text", onClick: form.remove, modifier: Modifier.css({ "margin-inline-end": "auto" }) }, () => Text(words.removeLink));
        Button({ variant: "text", onClick: form.dismiss }, () => Text(words.cancel));
        Button({ onClick: form.apply }, () => Text(words.apply));
      });
    });
  });
};
/** Asks what is in a picture. */
export const EditorPictureDialog = (): void => {
  const { state, words } = LocalEditor.current;
  const form = rememberEditorPictureForm(state);
  Dialog({ open: form.isOpen, onDismissRequest: form.dismiss, label: words.pictureDialog, modifier: Modifier.width("min(440px, calc(100vw - 32px))") }, () => {
    Column({ modifier: Modifier.fillMaxWidth(), verticalArrangement: Arrangement.spacedBy(Spacing.large) }, () => {
      Text(words.pictureDialog, { as: "h2", style: Typography.title });
      if (form.src) Element("img", { attrs: { src: form.src, alt: form.description }, modifier: Modifier.css({ "max-width": "100%", "max-height": "200px", "object-fit": "contain", margin: "0 auto" }).borderRadius(Shapes.small) });
      TextField({ label: words.pictureDescription, supportingText: words.pictureHelp, value: form.description, onValueChange: form.onDescriptionChange, autocomplete: "off", autofocus: true, onSubmit: form.apply });
      Row(actions, () => {
        Button({ variant: "text", onClick: form.dismiss }, () => Text(words.cancel));
        Button({ onClick: form.apply }, () => Text(words.apply));
      });
    });
  });
};
