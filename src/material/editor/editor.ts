import {
  BasicTextCounter, CompositionLocalProvider, derivedStateOf, Element, Modifier, onFocusChanged, remember, rememberField, rememberUpdatedState, type Content, type WithModifier,
} from "../../framework.ts";
import {
  BasicEditor, LocalEditor, EDITOR_PICTURE_TYPES, rememberEditorText, rememberEditorWords, type EditorBehavior, type EditorModifiers, type EditorState, type EditorToolbarItem,
} from "../../editor/index.ts";
import { rememberFilePicker } from "../../files/index.ts";
import { rememberSame } from "../../building-blocks/index.ts";
import { onlyGiven, type ControlMessage } from "../form/control-message.ts";
import { isEnabledHere } from "../form/enabled.ts";
import { controlModifier } from "../form/form-css.ts";
import { FormHelperText } from "../form/form-helper-text.ts";
import { FormLabel } from "../form/form-label.ts";
import { lookFor, lookModifier } from "../look/customize.ts";
import { Colors, Shape } from "../theme/theme.ts";
import { variantModifier } from "../typography/typography.ts";
import { EditorLinkDialog, EditorPictureDialog } from "./editor-dialogs.ts";
import { textLook, textRoot, useEditorBoxCss, type EditorDefaults } from "./editor-look.ts";
import { EditorToolbar } from "./editor-toolbar.ts";

export interface EditorProps extends WithModifier, EditorBehavior, EditorDefaults, ControlMessage {
  /** Its name, above the box. */
  label: string;
  /** Only screen readers get to know the label. */
  hiddenLabel?: boolean;
  /** Which buttons there are, or a composable that draws them, such as EditorToolbar() with buttons of your own. false for none. */
  toolbar?: readonly EditorToolbarItem[] | Content | false;
  /** Letters, as people count them. A longer text is not cut off: the counter and the field say that it is too long. In a form, add `EditorRules.length()`. */
  maxLength?: number;
  /** Shows how much of maxLength is used. Default: true when there is one */
  showCounter?: boolean;
  /** Read aloud near the limit, e.g. (used, max) => `${max - used} characters left`. */
  counterLabel?: (used: number, max: number) => string;
  /** Lines that there is room for at the beginning. Default: 6 */
  minRows?: number;
  /** Where growing stops and scrolling starts. */
  maxRows?: number;
  /** The look of what is in the text, instead of that of `Markdown`. */
  modifiers?: EditorModifiers;
}

/** Only this runs with every letter. */
const LengthCounter = ({ state, max, counterLabel, look }: { state: EditorState; max: number; counterLabel: EditorProps["counterLabel"]; look: EditorDefaults }): void => {
  const used = state.length;
  const color = used > max ? look.colors?.error ?? Colors.errorText : look.colors?.helperText ?? Colors.textSecondary;
  BasicTextCounter({ used, max, counterLabel, color, modifier: variantModifier("caption").css({ "font-variant-numeric": "tabular-nums", "margin-inline-start": "auto", "margin-top": "3px", "padding-inline": "14px", "flex-shrink": "0" }).overrideWith(look.parts?.counter) });
};

/**
 * A text with headings, lists, links, and pictures, in the look of an outlined field:
 *
 *   const text = rememberEditorState({ initial: data.article });
 *   Editor({ state: text, label: "Article" });
 *
 *   Editor({ label: "Message", ...form.field("message"), maxLength: 2000 });
 *
 * In a form its value is JSON. readDocument() reads that on the server, and `EditorContent` shows it without the code of the editor.
 */
export const Editor = (props: EditorProps): void => {
  const p = { ...props, ...lookFor("editor", props) };
  const { colors = {}, parts = {}, toolbar, maxLength, minRows = 6, maxRows, readOnly = false } = p;
  const enabled = isEnabledHere(p.enabled);
  useEditorBoxCss();
  const state = rememberEditorText(p);
  const words = rememberEditorWords(p.labels);
  const features = rememberSame(p.features ?? {});
  const field = rememberField({ label: p.label, error: p.error, supportingText: p.helperText });
  const isTooLong = remember(state, maxLength, () => derivedStateOf(() => maxLength !== undefined && state.length > maxLength)).value;
  const isInvalid = field.isInvalid || isTooLong;
  const isEditable = enabled && !readOnly;
  const { pictures } = p;
  const picker = rememberFilePicker({ accept: pictures?.accept ?? EDITOR_PICTURE_TYPES, maxBytes: pictures?.maxBytes, multiple: true, onPick: ({ files, rejected }) => state.addPictures([...files, ...rejected.map(({ file }) => file)]) });
  const context = rememberSame({ state, words, features, isEditable, pickPictures: pictures && picker.open });
  const events = rememberUpdatedState({ onFocus: p.onFocus, onBlur: p.onBlur });
  const wasIn = remember(() => ({ value: false }));

  const height = (rows: number) => `calc(${rows} * 1lh + 28px)`;
  const box = Modifier.css({ display: "flex", "flex-direction": "column", "background-color": colors.container ?? "transparent" }).color(enabled ? colors.content ?? Colors.textPrimary : Colors.textDisabled).borderRadius(Shape.borderRadius)
    .css(colors.border ? { "--m-line": colors.border } : {}).attr("data-m-editor", "")
    // The buttons belong to the field, so going to one of them is not leaving it.
    .then(onFocusChanged(({ hasFocus }) => {
      if (hasFocus === wasIn.value) return;
      wasIn.value = hasFocus;
      if (hasFocus) events.value.onFocus?.();
      else events.value.onBlur?.();
    })).overrideWith(lookModifier({ shape: p.shape }));

  CompositionLocalProvider([LocalEditor.provides(context)], () => {
    Element("div", { modifier: controlModifier({ color: p.color, isInvalid, isEnabled: enabled, colors: { focused: colors.focused, error: colors.error } }).css({ display: "flex", "flex-direction": "column", "min-width": "0" }).fillMaxWidth().overrideWith(p.modifier) }, () => {
      // No <label>: that names inputs only, and would press the first button of the toolbar.
      if (!p.hiddenLabel) FormLabel(p.label, { as: "span", field, required: p.required, enabled, colors: onlyGiven({ content: colors.label }), modifier: Modifier.css({ "margin-bottom": "6px", width: "fit-content" }).on("click", () => state.focus()).overrideWith(parts.label) });
      Element("div", { modifier: box.overrideWith(parts.field) }, () => {
        if (toolbar !== false && !readOnly) {
          if (typeof toolbar === "function") toolbar();
          else EditorToolbar({ items: toolbar });
        }
        BasicEditor({
          state, features, shortcuts: p.shortcuts, pictures, remotePictures: p.remotePictures, schemes: p.schemes, limits: p.limits, labels: p.labels, name: p.name, placeholder: p.placeholder, required: p.required, enabled, readOnly,
          autofocus: p.autofocus, onKeyEvent: p.onKeyEvent, invalid: isInvalid, label: p.hiddenLabel ? p.label : undefined, field: { id: field.id, labelId: p.hiddenLabel ? null : field.labelId, messageId: field.messageId },
          modifiers: { ...textLook(), ...p.modifiers }, modifier: maxRows ? Modifier.css({ "max-height": height(maxRows), "overflow-y": "auto" }) : undefined,
          textModifier: textRoot.css({ outline: "none", "border-radius": "inherit" }).heightIn({ min: height(minRows) }).padding(14).overrideWith(lookModifier({ textStyle: p.textStyle, contentPadding: p.contentPadding })).overrideWith(parts.text),
        });
      });
      Element("div", { modifier: Modifier.css({ display: "flex" }) }, () => {
        FormHelperText(field.message, { field, invalid: field.isInvalid, enabled, contained: true, animationSpec: p.animationSpec, modifier: parts.helperText, colors: onlyGiven({ content: colors.helperText, error: colors.error }) });
        if (maxLength !== undefined && p.showCounter !== false) LengthCounter({ state, max: maxLength, counterLabel: p.counterLabel, look: p });
      });
    });
    if (isEditable) {
      EditorLinkDialog({ schemes: p.schemes });
      EditorPictureDialog();
    }
  });
};
