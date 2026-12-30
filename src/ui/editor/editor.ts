import {
  Arrangement, Column, CompositionLocalProvider, derivedStateOf, Element, Modifier, onFocusChanged, remember, rememberField, rememberUpdatedState, Row, type Content, type WithModifier,
} from "../../framework.ts";
import {
  BasicEditor, LocalEditor, EDITOR_PICTURE_TYPES, rememberEditorText, rememberEditorWords, type EditorBehavior, type EditorModifiers, type EditorState, type EditorToolbarItem,
} from "../../editor/index.ts";
import { rememberFilePicker } from "../../files/index.ts";
import { rememberSame } from "../../building-blocks/index.ts";
import { Message } from "../form/control-message.ts";
import { Counter } from "../form/counter.ts";
import { wellLook } from "../form/field-look.ts";
import { lookFor, lookModifier } from "../look/customize.ts";
import type { Animated } from "../overlay/theme-speed.ts";
import { Text } from "../text/text.ts";
import { Colors, Typography } from "../theme/theme.ts";
import { EditorLinkDialog, EditorPictureDialog } from "./editor-dialogs.ts";
import { textLook, textRoot, useEditorBoxCss, type EditorLook } from "./editor-look.ts";
import { EditorToolbar } from "./editor-toolbar.ts";

export interface EditorProps extends WithModifier, Omit<EditorBehavior, "labels">, EditorLook, Animated {
  /** Required, so screen readers can name the field. */
  label: string;
  /** Hide the label visually. */
  hideLabel?: boolean;
  /** Hint below the field. */
  supportingText?: string;
  /** Error message. When set, the field is marked invalid. */
  error?: string | null;
  /** The words of its buttons and dialogs, in the language of the app. */
  labels?: EditorBehavior["labels"];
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
const LengthCounter = ({ state, max, counterLabel, look }: { state: EditorState; max: number; counterLabel: EditorProps["counterLabel"]; look: EditorLook }): void =>
  Counter({ used: state.length, max, counterLabel, colors: look.colors, modifier: look.parts?.counter });

/**
 * A text with headings, lists, links, and pictures, in the look of a field:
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
  const { colors = {}, parts = {}, toolbar, maxLength, minRows = 6, maxRows, enabled = true, readOnly = false } = p;
  useEditorBoxCss();
  const state = rememberEditorText(p);
  const words = rememberEditorWords(p.labels);
  const features = rememberSame(p.features ?? {});
  const field = rememberField({ label: p.label, error: p.error, supportingText: p.supportingText });
  const isTooLong = remember(state, maxLength, () => derivedStateOf(() => maxLength !== undefined && state.length > maxLength)).value;
  const isInvalid = field.isInvalid || isTooLong;
  const isEditable = enabled && !readOnly;
  const { pictures } = p;
  const picker = rememberFilePicker({ accept: pictures?.accept ?? EDITOR_PICTURE_TYPES, maxBytes: pictures?.maxBytes, multiple: true, onPick: ({ files, rejected }) => state.addPictures([...files, ...rejected.map(({ file }) => file)]) });
  const context = rememberSame({ state, words, features, isEditable, pickPictures: pictures && picker.open });
  const events = rememberUpdatedState({ onFocus: p.onFocus, onBlur: p.onBlur });
  const wasIn = remember(() => ({ value: false }));

  const height = (rows: number) => `calc(${rows} * 1lh + 24px)`;
  const box = wellLook("outlined", { isInvalid, isEnabled: enabled, isReadOnly: readOnly }, { ...p, contentPadding: 0, parts: undefined }).css({ display: "flex", "flex-direction": "column", padding: "0" })
    // The buttons belong to the field, so going to one of them is not leaving it.
    .then(onFocusChanged(({ hasFocus }) => {
      if (hasFocus === wasIn.value) return;
      wasIn.value = hasFocus;
      if (hasFocus) events.value.onFocus?.();
      else events.value.onBlur?.();
    })).attr("data-k-editor-box", "");

  CompositionLocalProvider([LocalEditor.provides(context)], () => {
    Column({ modifier: Modifier.fillMaxWidth().alpha(enabled ? 1 : 0.5).overrideWith(p.modifier), verticalArrangement: Arrangement.spacedBy(6) }, () => {
      // No <label>: that names inputs only, and would press the first button of the toolbar.
      if (!p.hideLabel) Text(p.label, { as: "span", style: Typography.label, color: colors.label, modifier: Modifier.attrs({ id: field.labelId! }).on("click", () => state.focus()).css({ width: "fit-content" }).overrideWith(parts.label) });
      Element("div", { modifier: box.overrideWith(parts.field) }, () => {
        if (toolbar !== false && !readOnly) {
          if (typeof toolbar === "function") toolbar();
          else EditorToolbar({ items: toolbar });
        }
        BasicEditor({
          state, features, shortcuts: p.shortcuts, pictures, remotePictures: p.remotePictures, schemes: p.schemes, limits: p.limits, labels: p.labels, name: p.name, placeholder: p.placeholder, required: p.required, enabled, readOnly,
          autofocus: p.autofocus, onKeyEvent: p.onKeyEvent, invalid: isInvalid, label: p.hideLabel ? p.label : undefined, field: { id: field.id, labelId: p.hideLabel ? null : field.labelId, messageId: field.messageId },
          modifiers: { ...textLook(), ...p.modifiers }, modifier: maxRows ? Modifier.css({ "max-height": height(maxRows), "overflow-y": "auto" }) : undefined,
          textModifier: textRoot.css({ outline: "none", "border-radius": "inherit" }).heightIn({ min: height(minRows) }).padding({ horizontal: 14, vertical: 12 }).overrideWith(lookModifier({ textStyle: p.textStyle, contentPadding: p.contentPadding })).overrideWith(parts.text),
        });
      });
      const below = () => Message(p, field.message, { color: field.isInvalid ? colors.error ?? Colors.error : colors.message ?? Colors.muted, modifier: Modifier.id(field.messageId ?? `${field.id}-message`).overrideWith(parts.message) });
      if (maxLength === undefined || p.showCounter === false) return below();
      Row({ modifier: Modifier.fillMaxWidth(), horizontalArrangement: Arrangement.spacedBy(12) }, () => {
        below();
        LengthCounter({ state, max: maxLength, counterLabel: p.counterLabel, look: p });
      });
    });
    if (isEditable) {
      EditorLinkDialog({ schemes: p.schemes });
      EditorPictureDialog();
    }
  });
};
