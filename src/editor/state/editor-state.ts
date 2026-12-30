import { mutableStateOf, withObserver, type MutableState } from "../../runtime/state.ts";
import { ADOPT } from "../../saveable/saver.ts";
import { documentLength } from "../document/document-text.ts";
import { documentOf } from "../document/document-of.ts";
import type { EditorDocument } from "../document/nodes.ts";
import { checkedDocument, isBlank } from "../document/read-document.ts";
import type { EditorCommand } from "./commands.ts";
import type { CommandStatus, CreateEngine, EditorEngine, EngineConfig, LinkInfo, PictureInfo } from "./engine-contract.ts";

const OFF: CommandStatus = { isActive: false, isEnabled: false };
const isSameStatus = { equivalent: (a: CommandStatus, b: CommandStatus) => a.isActive === b.isActive && a.isEnabled === b.isEnabled };

/** Internal: how the parts of an editor reach what is not for apps. */
export const CONNECT = Symbol("connect");
export interface EditorConnection {
  attach(create: CreateEngine, element: HTMLElement, config: EngineConfig): () => void;
  configure(config: EngineConfig): void;
  listen(listener: EditorListener): () => void;
  focusAt(point: { x: number; y: number } | undefined): void;
}
export interface EditorListener {
  onDocument?(document: EditorDocument): void;
  onSpeak?(text: string): void;
  onFocusChange?(hasFocus: boolean): void;
}

/**
 * The text of an editor, and all that a toolbar needs to know. Everything can be read while composing, and only what has changed runs again: a button that
 * reads `isActive("bold")` does not run while somebody types.
 *
 * It outlives the editor on the page. One that goes away and comes back has its text, its selection, and what can be undone.
 */
export class EditorState {
  private readonly current: MutableState<EditorDocument>;
  private readonly statuses = new Map<EditorCommand, MutableState<CommandStatus>>();
  /** Changes with everything that the engine tells, for questions that are not asked all the time. */
  private readonly moment = mutableStateOf(0);
  private readonly focused = mutableStateOf(false);
  private readonly ready = mutableStateOf(false);
  private readonly uploading = mutableStateOf(false);
  private readonly asked = mutableStateOf<"link" | "picture" | null>(null);
  private readonly listeners = new Set<EditorListener>();
  private engine: EditorEngine | null = null;

  constructor(document: EditorDocument = documentOf([])) {
    this.current = mutableStateOf(checkedDocument(document));
  }

  /** What was written so far, as plain data. writeDocument() makes JSON of it. Blocks that did not change stay the same objects. */
  get document(): EditorDocument { return this.current.value; }
  get isEmpty(): boolean { return isBlank(this.document.children); }
  /** Letters, as people count them. */
  get length(): number { return documentLength(this.document); }
  get hasFocus(): boolean { return this.focused.value; }
  /** false until the editor is on the page and its code has arrived. Commands do nothing before. */
  get isReady(): boolean { return this.ready.value; }
  /** Pictures are on their way. They are part of `document` once they have arrived. */
  get isUploading(): boolean { return this.uploading.value; }

  /** Whether a button should look pressed: the mark is on, or the cursor is in such a block. */
  isActive(command: EditorCommand): boolean { return this.statusOf(command).value.isActive; }
  /** Whether it would do anything now. */
  canRun(command: EditorCommand): boolean { return this.statusOf(command).value.isEnabled; }
  /** Does what the button says. The same again takes a mark or a block away. "link" and "picture" open their dialog. */
  run(command: EditorCommand): boolean { return this.engine?.run(command) ?? false; }

  /** Another text in the place of this one, as one step that can be undone. The cursor stays where it is when its surroundings do. */
  replace(document: EditorDocument): void {
    const next = checkedDocument(document);
    if (this.engine) this.engine.replace(next);
    else this.current.value = next;
  }
  /** Begins with another text, such as the next letter. Nothing of the last one can be undone. */
  open(document: EditorDocument): void {
    const next = checkedDocument(document);
    if (this.engine) this.engine.open(next);
    else this.current.value = next;
  }
  /** Puts something in the place of what is selected, such as a signature. */
  insert(document: EditorDocument): void {
    const next = checkedDocument(document);
    if (this.engine) this.engine.insert(next);
    else this.current.value = documentOf([...withObserver(null, () => this.document.children), ...next.children]);
  }
  focus(): void { this.engine?.focus(); }

  /** Which dialog is wanted, by a button, a key, or a picture. A toolbar of your own shows it, and calls closeDialog(). */
  get dialog(): "link" | "picture" | null { return this.asked.value; }
  openDialog(dialog: "link" | "picture"): void { this.asked.value = dialog; }
  closeDialog(): void { this.asked.value = null; }
  /** The link at the cursor. Its `href` is "" when there is none. */
  get link(): LinkInfo {
    void this.moment.value;
    return this.engine?.link() ?? { href: "", text: "" };
  }
  /** Links what is selected, or changes the link at the cursor. Without a selection, `text` is written. null takes the link away. */
  setLink(href: string | null, text?: string): void { this.engine?.setLink(href, text); }
  /** The picture that is selected. */
  get picture(): PictureInfo | null {
    void this.moment.value;
    return this.engine?.picture() ?? null;
  }
  describePicture(contentDescription: string): void { this.engine?.describePicture(contentDescription); }
  /** Sends files and shows them at the cursor meanwhile. Only with the option `pictures` of the editor. */
  addPictures(files: Iterable<File>): void { this.engine?.addPictures(files); }

  /** For onCleared() of a ViewModel. rememberEditorState() does it by itself. */
  dispose(): void {
    this.engine?.dispose();
    this.engine = null;
    this.ready.value = false;
  }

  private statusOf(command: EditorCommand): MutableState<CommandStatus> {
    let status = this.statuses.get(command);
    if (!status) this.statuses.set(command, status = mutableStateOf(this.engine?.status(command) ?? OFF, isSameStatus));
    return status;
  }
  private refresh(): void {
    for (const [command, status] of this.statuses) status.value = (this.ready.value && this.engine?.status(command)) || OFF;
    this.uploading.value = this.engine?.hasUploads() ?? false;
    this.moment.value++;
  }

  /** @internal */
  readonly [CONNECT]: EditorConnection = this.connection();
  private connection(): EditorConnection {
    const state = this;
    let isAttached = false;
    return {
      focusAt: (point) => state.engine?.focus(point),
      attach: (create, element, config) => withObserver(null, () => {
        if (isAttached) throw new Error("Two editors on the page have the same state. Give each its own rememberEditorState().");
        isAttached = true;
        state.engine ??= create({
          onChange: (document) => {
            if (document) state.current.value = document;
            state.refresh();
            if (document) for (const listener of state.listeners) listener.onDocument?.(document);
          },
          onFocusChange: (hasFocus) => {
            state.focused.value = hasFocus;
            for (const listener of state.listeners) listener.onFocusChange?.(hasFocus);
          },
          onSpeak: (text) => { for (const listener of state.listeners) listener.onSpeak?.(text); },
          onAsk: (dialog) => state.openDialog(dialog),
        }, state.document, config.features);
        state.engine.attach(element, config);
        state.ready.value = true;
        state.refresh();
        return () => {
          isAttached = false;
          state.engine?.detach();
          state.ready.value = false;
          state.focused.value = false;
          state.refresh();
        };
      }),
      configure: (config) => withObserver(null, () => {
        state.engine?.configure(config);
        state.refresh();
      }),
      listen: (listener) => {
        state.listeners.add(listener);
        return () => { state.listeners.delete(listener); };
      },
    };
  }
  /** For rememberSaveable(). */
  [ADOPT](restored: EditorState): void { this.open(restored.document); }
}
