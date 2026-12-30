import { DisposableEffect } from "../../runtime/effects.ts";
import { remember } from "../../runtime/remember.ts";
import { mutableStateOf } from "../../runtime/state.ts";
import { isAllowedAddress, MARKDOWN_SCHEMES } from "../../markdown/content/safe-addresses.ts";
import type { EditorState } from "../state/editor-state.ts";

/** What people type for an address: "example.com" is a website, and "me@example.com" a mail. Null when it cannot be one that is allowed. */
export const addressFromInput = (input: string, schemes: readonly string[] = MARKDOWN_SCHEMES): string | null => {
  const text = input.trim();
  if (!text || /\s/.test(text)) return null;
  const whole = /^[^\s@/:]+@[^\s@/]+\.[^\s@/]+$/.test(text) ? `mailto:${text}` : /^[\p{L}\p{N}-]+(\.[\p{L}\p{N}-]+)+(:\d+)?([/?#].*)?$/u.test(text) ? `https://${text}` : text;
  return isAllowedAddress(whole, schemes) && /^([a-z][\w+.-]*:.|[/?#])/i.test(whole) ? whole : null;
};

export interface EditorDialogForm {
  /** Shown while this is true. */
  isOpen: boolean;
  dismiss: () => void;
}
export interface EditorLinkForm extends EditorDialogForm {
  address: string;
  onAddressChange: (address: string) => void;
  text: string;
  onTextChange: (text: string) => void;
  /** The address was tried and cannot be used. */
  isWrong: boolean;
  /** There is a link that can be taken away. */
  hasLink: boolean;
  apply: () => void;
  remove: () => void;
}
/** Everything about the dialog for a link but its look. It opens when a button or Mod+K asks for it. */
export const rememberEditorLinkForm = (state: EditorState, schemes?: readonly string[]): EditorLinkForm => {
  const typed = remember(state, () => mutableStateOf({ address: "", text: "", isWrong: false, hasLink: false }));
  const isOpen = state.dialog === "link";
  DisposableEffect(state, isOpen, () => {
    if (!isOpen) return;
    const { href, text } = state.link;
    typed.value = { address: href, text, isWrong: false, hasLink: href !== "" };
  });
  // The dialog gives the focus back to where it was: to the text, or to the button of somebody who uses the keyboard.
  const close = () => state.closeDialog();
  const { address, text, isWrong, hasLink } = typed.value;
  return {
    isOpen, address, text, isWrong, hasLink, dismiss: close,
    onAddressChange: (next) => { typed.value = { ...typed.value, address: next, isWrong: false }; },
    onTextChange: (next) => { typed.value = { ...typed.value, text: next }; },
    apply: () => {
      const href = addressFromInput(address, schemes);
      if (!href) return void (typed.value = { ...typed.value, isWrong: true });
      close();
      state.setLink(href, text);
    },
    remove: () => {
      close();
      state.setLink(null);
    },
  };
};

export interface EditorPictureForm extends EditorDialogForm {
  /** To look at while describing it. */
  src: string;
  description: string;
  onDescriptionChange: (description: string) => void;
  apply: () => void;
}
/** The same for the dialog that asks what is in a picture. */
export const rememberEditorPictureForm = (state: EditorState): EditorPictureForm => {
  const typed = remember(state, () => mutableStateOf({ src: "", description: "" }));
  const isOpen = state.dialog === "picture";
  DisposableEffect(state, isOpen, () => {
    const picture = isOpen ? state.picture : null;
    if (picture) typed.value = { src: picture.src, description: picture.contentDescription };
  });
  // The dialog gives the focus back to where it was: to the text, or to the button of somebody who uses the keyboard.
  const close = () => state.closeDialog();
  return {
    isOpen, ...typed.value, dismiss: close,
    onDescriptionChange: (description) => { typed.value = { ...typed.value, description }; },
    apply: () => {
      close();
      state.describePicture(typed.value.description);
    },
  };
};
