import { announce } from "../../basic/text/live-region.ts";
import { fieldAttributes, givenAttributes, type Field, type FieldIds } from "../../basic/text/field-parts.ts";
import { FormValue } from "../../basic/text/form-value.ts";
import { isFocusFree } from "../../basic/text/text-input.ts";
import { Element, type WithModifier } from "../../foundation/element.ts";
import { visuallyHidden } from "../../foundation/announcement.ts";
import { rememberSame } from "../../markdown/content/markdown-look.ts";
import { currentGroup, emit, key } from "../../runtime/composer.ts";
import { DisposableEffect } from "../../runtime/effects.ts";
import { remember, rememberElementRef, rememberId, rememberUpdatedState } from "../../runtime/remember.ts";
import { mutableStateOf } from "../../runtime/state.ts";
import { Modifier, type ModifierChain } from "../../style/modifier.ts";
import { lookOf, type EditorModifiers } from "../content/editor-look.ts";
import { StaticText } from "../content/static-text.ts";
import { withFeatures, type EditorFeatures } from "../document/features.ts";
import type { EditorLimits } from "../document/read-document.ts";
import { documentToMarkdown } from "../document/to-markdown.ts";
import { CONNECT, EditorState } from "../state/editor-state.ts";
import type { CreateEngine, EngineConfig } from "../state/engine-contract.ts";
import type { EditorPictures } from "../state/pictures.ts";
import { rememberEditorState } from "../state/remember-editor-state.ts";
import { ENGLISH, type EditorLabels, type EditorWords } from "../state/words.ts";
import { useEditorCss } from "./editor-css.ts";
import { documentOfValue, valueOf } from "./field-value.ts";
import { loadedEngine, loadEngine } from "./load-engine.ts";

/** Where the text is: in a state, or in a field of a form as `value` and `onValueChange`, such as from `form.field("body")`. */
export interface EditorTextProps {
  /** From rememberEditorState(), or from a ViewModel. */
  state?: EditorState;
  /** The text as JSON, or "" for none. It is what writeDocument() writes. */
  value?: string;
  /** Gets the new JSON after every change. */
  onValueChange?: (value: string) => void;
}
export interface EditorBehavior extends EditorTextProps {
  /** Which kinds of text there are. All of them by default. */
  features?: EditorFeatures;
  /** Signs of Markdown become what they stand for: "# " a heading, "- " a list, "**bold**" bold. Backspace takes it back. Default: true */
  shortcuts?: boolean;
  /** Lets people add pictures. Without it, only those that are in the text already are shown. */
  pictures?: EditorPictures;
  /** Pictures in pasted text stay on the website they come from, and everybody who reads the text loads them from there. Without it, they become links. Default: false */
  remotePictures?: boolean;
  /** What an address of a link may begin with. Default: http, https, mailto, and tel */
  schemes?: readonly string[];
  /** For what is pasted and dropped, and for `value`. */
  limits?: EditorLimits;
  /** The words on its buttons and for screen readers, in the language of the app. */
  labels?: EditorLabels;
  /** Used by forms. Without JavaScript, a plain field with this name is in its place, with the text in Markdown. */
  name?: string;
  placeholder?: string;
  required?: boolean;
  enabled?: boolean;
  /** Can be read and copied, but not changed. */
  readOnly?: boolean;
  /** Takes the focus when it appears, or when the dialog around it opens. At most one per page or dialog. */
  autofocus?: boolean;
  onFocus?: () => void;
  onBlur?: () => void;
  /** Return true when the key was handled. Not called for keys of an input method. */
  onKeyEvent?: (event: KeyboardEvent) => boolean | void;
}
export interface BasicEditorProps extends WithModifier, EditorBehavior {
  /** From rememberField(): connects the label and the message. */
  field?: Field | FieldIds;
  /** The name for screen readers when no label is on the screen. */
  label?: string;
  /** Follows `field` by default. */
  invalid?: boolean;
  /** The look of the text in it. */
  modifiers?: EditorModifiers;
  /** For the element with the text. `modifier` belongs to the one around it. */
  textModifier?: ModifierChain;
}

/** All words, those of the app before those in English. */
export const rememberWords = (labels: EditorLabels = {}): EditorWords => {
  const given = rememberSame(labels);
  return remember(given, () => ({ ...ENGLISH, ...given }));
};

/** The state behind `value`: what people write goes out, and what the app says comes in, unless it is only the answer to that. */
export const rememberEditorText = ({ state, value, onValueChange, limits, schemes }: Pick<EditorBehavior, "state" | "value" | "onValueChange" | "limits" | "schemes">): EditorState => {
  const options = rememberSame({ ...limits, schemes });
  const own = rememberEditorState({ initial: state || value === undefined ? undefined : documentOfValue(value, options) });
  const latest = rememberUpdatedState({ value, onValueChange });
  const sent = remember(() => ({ values: [] as string[] }));
  const text = state ?? own;
  DisposableEffect(text, () => text[CONNECT].listen({
    onDocument: (document) => {
      const { value: known, onValueChange: tell } = latest.value;
      if (!tell) return;
      const next = valueOf(document);
      if (next === (sent.values.at(-1) ?? known)) return;
      sent.values.push(next);
      // An app that never gives a value back would fill the memory.
      if (sent.values.length > 50) sent.values.shift();
      tell(next);
    },
  }));
  DisposableEffect(text, value, () => {
    if (value === undefined || state) return;
    const at = sent.values.indexOf(value);
    if (at >= 0) return void sent.values.splice(0, at + 1);
    if (value === valueOf(text.document)) return;
    sent.values = [];
    text.replace(documentOfValue(value, options));
  });
  return text;
};

/** Hands what has changed to the engine, once the page is ready. The engine never sees a composition, and a composition never touches its elements. */
const Configure = (state: EditorState, config: EngineConfig): void => DisposableEffect(state, config, () => state[CONNECT].configure(config));
/** Only this runs at every letter when the form is one without a FormState. */
const SentText = (name: string, state: EditorState): void => FormValue(name, valueOf(state.document));
/** Exported pages have it in their HTML, and only a browser without scripts looks into it. What is sent last counts, which is this field. */
const FieldWithoutScript = (p: BasicEditorProps, state: EditorState): void => {
  const isOnServer = !currentGroup("FieldWithoutScript").root.host.interactive;
  Element("noscript", {}, import.meta.env.SSR && isOnServer ? () => {
    Element("textarea", {
      value: documentToMarkdown(state.document),
      attrs: givenAttributes({ name: p.name, rows: 10, placeholder: p.placeholder, required: p.required, readonly: p.readOnly, "aria-label": p.label, ...fieldAttributes(p.field, p.invalid), id: undefined }), modifier: Modifier.css({ width: "100%", font: "inherit" }),
    });
  } : undefined);
};

/**
 * A text with a look that people can change, without a look of its own around it. Its engine is downloaded when it is shown. Until then, and on exported
 * pages, the text is there to read, and nothing moves afterwards.
 *
 *   const text = rememberEditorState({ initial: data.article });
 *   BasicToolbar({ label: "Formatting" }, () => BasicToggleButton({ checked: text.isActive("bold"), onCheckedChange: () => text.run("bold") }, () => BasicText("Bold")));
 *   BasicEditor({ state: text, label: "Article" });
 */
export const BasicEditor = (p: BasicEditorProps): void => {
  useEditorCss();
  const state = rememberEditorText(p);
  const words = rememberWords(p.labels);
  const features = rememberSame(p.features ?? {});
  const limits = rememberSame({ ...p.limits, schemes: p.schemes });
  const modifiers = rememberSame(p.modifiers ?? {});
  const isEditable = p.enabled !== false && !p.readOnly;
  const hintId = rememberId("editor");
  const isInvalid = p.invalid ?? (p.field !== undefined && "isInvalid" in p.field && p.field.isInvalid);
  const hasHint = isEditable && features.bulletList !== false;

  const look = lookOf(modifiers);
  const { classes, attrs: given, style } = (p.textModifier ?? Modifier).toProps();
  const field = fieldAttributes(p.field, isInvalid);
  const styles = Object.fromEntries(Object.entries({ ...style, ...(p.placeholder && { "--k-editor-placeholder": JSON.stringify(p.placeholder.replace(/\s+/g, " ")) }) }));
  const attributes = givenAttributes({
    ...Object.fromEntries(Object.entries(given).map(([name, value]) => [name, value === true ? "" : value == null || value === false ? undefined : String(value)])),
    role: "textbox", "aria-multiline": "true", tabindex: p.enabled === false ? undefined : "0", "data-k-editor-text": "", "aria-label": p.label, ...field,
    "aria-describedby": [field["aria-describedby"], hasHint && hintId].filter(Boolean).join(" ") || undefined,
    "aria-placeholder": p.placeholder, "aria-required": p.required && "true", "aria-readonly": p.readOnly && "true", "aria-disabled": p.enabled === false && "true",
  }) as Record<string, string>;
  const forEngine = { ...attributes, class: classes.join(" "), style: Object.entries(styles).map(([name, value]) => `${name}:${value}`).join(";") };
  const latest = rememberUpdatedState(p);
  const onKeyEvent = remember(() => (event: KeyboardEvent) => latest.value.onKeyEvent?.(event));
  const config = rememberSame<EngineConfig>({
    features, limits, words, isEditable, onKeyEvent, shortcuts: p.shortcuts !== false, remotePictures: p.remotePictures === true, pictures: p.pictures && rememberSame(p.pictures),
    look: remember(look.key, () => look), attributes: rememberSame(forEngine),
  });

  const box = rememberElementRef();
  const before = rememberElementRef();
  const engine = remember(() => mutableStateOf<CreateEngine | "failed" | null>(null));
  /** Somebody was faster than the download. */
  const early = remember(() => ({ point: undefined as { x: number; y: number } | undefined }));
  const load = () => {
    engine.value = loadedEngine();
    if (!engine.value) loadEngine().then((create) => { engine.value = create; }, () => { engine.value = "failed"; });
  };
  DisposableEffect(engine, load);
  DisposableEffect(state, () => state[CONNECT].listen({
    onSpeak: (text) => { if (box.current) announce(box.current, text, "polite"); },
    onFocusChange: (hasFocus) => (hasFocus ? latest.value.onFocus?.() : latest.value.onBlur?.()),
  }));

  Element("div", { modifier: Modifier.fillMaxWidth().then(p.modifier), ref: box }, () => {
    const create = engine.value;
    if (typeof create === "function") {
      key("live", () => Element("div", { modifier: Modifier.attr("data-k-needs-script", "").attach<EngineConfig>({
        name: "editor", key: state, value: config,
        setup: (element, read) => {
          const hadFocus = document.activeElement === before.current && before.current !== null;
          const detach = state[CONNECT].attach(create, element, read());
          if (early.point || hadFocus) state[CONNECT].focusAt(early.point);
          else if (latest.value.autofocus && (isFocusFree() || document.activeElement!.closest("dialog"))) state.focus();
          early.point = undefined;
          return detach;
        },
      }) }));
      Configure(state, config);
    } else {
      key("still", () => Element("div", { modifier: Modifier.attr("data-k-needs-script", "") }, () => {
        const shown = withFeatures(state.document, features);
        emit("div", {
          ref: before, classes, style: styles, attrs: { ...attributes, "aria-busy": create === "failed" ? null : "true", "data-k-empty": state.isEmpty ? "" : null },
          on: { pointerdown: (e: PointerEvent) => { if (isEditable) early.point = { x: e.clientX, y: e.clientY }; } },
        }, () => StaticText(shown, config.look));
      }));
      if (create === "failed") Element("p", { attrs: { role: "alert" } }, () => {
        Element("span", { text: `${words.notLoaded} ` });
        Element("button", { attrs: { type: "button" }, on: { click: load }, text: words.tryAgain });
      });
    }
    if (hasHint) Element("div", { modifier: visuallyHidden, attrs: { id: hintId }, text: words.leaveHint });
    if (p.name && p.enabled !== false) {
      if (p.value !== undefined && !p.state) FormValue(p.name, p.value);
      else SentText(p.name, state);
      FieldWithoutScript(p, state);
    }
  });
};
