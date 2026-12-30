import type { EditorLook } from "../content/editor-look.ts";
import type { EditorFeatures } from "../document/features.ts";
import type { EditorDocument } from "../document/nodes.ts";
import type { ReadDocumentOptions } from "../document/read-document.ts";
import type { EditorCommand } from "./commands.ts";
import type { EditorPictures } from "./pictures.ts";
import type { EditorWords } from "./words.ts";

/*
 * What the rest of the editor asks of the engine. Only src/editor/engine/ knows which one it is, and nothing of it appears in here, so another one could
 * take its place. It is downloaded when the first editor is shown.
 */

export interface CommandStatus {
  isActive: boolean;
  isEnabled: boolean;
}
export interface LinkInfo {
  /** "" when there is none yet. */
  href: string;
  title?: string;
  /** What is chosen, or what the link says. */
  text: string;
}
export interface PictureInfo {
  src: string;
  contentDescription: string;
  /** Not there yet, so it is not in the document either. */
  isUploading: boolean;
}

export interface EngineConfig {
  features: EditorFeatures;
  limits: ReadDocumentOptions;
  /** Signs such as "# " and "**" become what they stand for. */
  shortcuts: boolean;
  remotePictures: boolean;
  pictures: EditorPictures | undefined;
  words: EditorWords;
  look: EditorLook;
  /** false when it is switched off, or only for reading. */
  isEditable: boolean;
  /** Of the element with the text: its role, its name, and its look. */
  attributes: Record<string, string>;
  onKeyEvent: ((event: KeyboardEvent) => boolean | void) | undefined;
}
/** What the engine tells the state. */
export interface EngineOwner {
  onChange(document: EditorDocument | null): void;
  onFocusChange(hasFocus: boolean): void;
  /** Something that a screen reader would not say by itself. */
  onSpeak(text: string): void;
  onAsk(what: "link" | "picture"): void;
}

export interface EditorEngine {
  /** Puts the text into an element. The engine alone changes what is inside of it. */
  attach(element: HTMLElement, config: EngineConfig): void;
  /** Takes it off the page. The text, the selection, and what can be undone stay. */
  detach(): void;
  configure(config: EngineConfig): void;
  dispose(): void;
  /** One step that can be undone. */
  replace(document: EditorDocument): void;
  /** Another text, with nothing to undo. */
  open(document: EditorDocument): void;
  insert(document: EditorDocument): void;
  status(command: EditorCommand): CommandStatus;
  run(command: EditorCommand): boolean;
  link(): LinkInfo;
  setLink(href: string | null, text?: string): void;
  picture(): PictureInfo | null;
  describePicture(contentDescription: string): void;
  addPictures(files: Iterable<File>): void;
  hasUploads(): boolean;
  /** With a point of the window, the cursor goes there. */
  focus(point?: { x: number; y: number }): void;
}
export type CreateEngine = (owner: EngineOwner, document: EditorDocument, features: EditorFeatures) => EditorEngine;
