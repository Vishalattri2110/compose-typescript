import { closeHistory, history } from "prosemirror-history";
import { Slice, type Schema } from "prosemirror-model";
import { EditorState as EngineState, NodeSelection, Plugin, Selection, TextSelection, type Transaction } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import { isAllowedAddress, MARKDOWN_SCHEMES } from "../../markdown/content/safe-addresses.ts";
import { withFeatures, type EditorFeatures } from "../document/features.ts";
import { documentOf } from "../document/document-of.ts";
import type { EditorDocument } from "../document/nodes.ts";
import { isBlank, markChecked } from "../document/read-document.ts";
import type { EditorCommand } from "../state/commands.ts";
import type { CommandStatus, CreateEngine, EditorEngine, EngineConfig, EngineOwner, LinkInfo, PictureInfo } from "../state/engine-contract.ts";
import { addressFrom, sliceFrom, writeSelection, type PasteOptions } from "./clipboard.ts";
import { commandFor, insertBlock, statusOf } from "./commands.ts";
import { blocksFrom, docOf, nodesOf } from "./convert.ts";
import { keyPlugins } from "./keys.ts";
import { linkAt, linkTransaction } from "./links.ts";
import { nodeViews, type PictureView } from "./node-views.ts";
import { pendingPictures, PictureUploads, settlePictures } from "./pictures.ts";
import { createSchema, type SchemaView } from "./schema.ts";
import { shortcutPlugin } from "./shortcuts.ts";

const NO_LOOK = { parts: {}, key: "" };

class ProseMirrorEngine implements EditorEngine {
  private state: EngineState;
  private view: EditorView | null = null;
  private config: EngineConfig | null = null;
  private readonly schemaView: SchemaView = { look: NO_LOOK, schemes: MARKDOWN_SCHEMES };
  private readonly undoing = history();
  private readonly uploads: PictureUploads;
  private readonly pictures = new Set<PictureView>();
  /** What has to wait until an input method is done: changing the page before that would end its word, or write it twice. */
  private waiting: (() => void)[] = [];
  private hasEscaped = false;
  private isPlainPaste = false;

  constructor(private readonly owner: EngineOwner, document: EditorDocument, private features: EditorFeatures) {
    this.uploads = new PictureUploads(() => this.config?.pictures, () => this.showUploads());
    this.state = this.stateFor(createSchema(features, this.schemaView), document);
  }

  // On the page

  attach(element: HTMLElement, config: EngineConfig): void {
    this.take(config);
    this.view = new EditorView(element, {
      state: this.state,
      dispatchTransaction: (tr) => this.dispatch(tr),
      attributes: (state) => ({ ...this.config!.attributes, ...(this.isEmptyDoc(state) && { "data-k-empty": "" }) }),
      editable: () => this.config!.isEditable,
      nodeViews: this.nodeViews(),
      handleClick: (view, pos, event) => this.openLink(view, pos, event),
      handleDOMEvents: {
        focus: () => { this.owner.onFocusChange(true); },
        blur: () => {
          this.hasEscaped = false;
          this.owner.onFocusChange(false);
        },
        keydown: (_, event) => this.beforeKey(event),
        keyup: () => { this.isPlainPaste = false; },
        mousedown: (view, event) => this.belowText(view, event),
        compositionend: () => { setTimeout(() => this.settle(), 50); },
        copy: (_, event) => this.copy(event), cut: (_, event) => this.copy(event),
        paste: (_, event) => this.paste(event),
        drop: (view, event) => this.drop(view, event),
      },
    });
  }
  detach(): void {
    this.view?.destroy();
    this.view = null;
    this.waiting = [];
  }
  dispose(): void {
    this.detach();
    this.uploads.dispose();
  }
  configure(config: EngineConfig): void {
    const before = this.config;
    if (!before || !this.view) return;
    const hasNewLook = config.look.key !== before.look.key || config.words !== before.words || Boolean(config.pictures) !== Boolean(before.pictures);
    this.take(config);
    this.view.setProps({ ...(hasNewLook && { nodeViews: this.nodeViews() }) });
    for (const picture of this.pictures) picture.show();
  }
  private take(config: EngineConfig): void {
    const before = this.config;
    this.config = config;
    Object.assign(this.schemaView, { look: config.look, schemes: config.limits.schemes ?? MARKDOWN_SCHEMES });
    const isSame = JSON.stringify(config.features) === JSON.stringify(this.features);
    if (!isSame) {
      this.features = config.features;
      this.state = this.stateFor(createSchema(config.features, this.schemaView), this.document());
      this.view?.updateState(this.state);
    } else if (config.shortcuts !== (before?.shortcuts ?? true)) {
      this.state = this.state.reconfigure({ plugins: this.plugins(this.state.schema) });
      this.view?.updateState(this.state);
    }
  }
  private nodeViews() { return nodeViews({ config: () => this.config!, uploads: this.uploads, onAsk: () => this.owner.onAsk("picture") }, this.pictures); }
  private plugins(schema: Schema): Plugin[] {
    return [
      ...(this.config?.shortcuts === false ? [] : [shortcutPlugin(schema, (command) => this.say(this.config!.words[command as EditorCommand]))]),
      ...keyPlugins(schema, { run: (command) => this.runByKey(command), hasShortcuts: () => this.config?.shortcuts !== false, mayLeave: () => this.hasEscaped, onTask: (isChecked) => this.say(isChecked ? this.config!.words.done : this.config!.words.notDone) }),
      this.undoing,
      new Plugin({ appendTransaction: (_, __, state) => settlePictures(state, this.uploads) }),
    ];
  }
  private stateFor(schema: Schema, document: EditorDocument): EngineState {
    return EngineState.create({ doc: docOf(schema, withFeatures(document, this.features).children), plugins: this.plugins(schema) });
  }

  // The text

  private document(): EditorDocument {
    const blocks = blocksFrom(this.state.doc.content);
    return markChecked(documentOf(isBlank(blocks) ? [] : blocks));
  }
  private isEmptyDoc({ doc }: EngineState): boolean { return doc.childCount === 1 && doc.firstChild!.type.name === "paragraph" && !doc.firstChild!.content.size; }

  private dispatch(tr: Transaction): void {
    const before = this.state;
    this.state = before.apply(tr);
    this.view?.updateState(this.state);
    const isNewDoc = !before.doc.eq(this.state.doc);
    this.owner.onChange(isNewDoc ? this.document() : null);
    this.settle();
  }
  private settle(): void {
    if (!this.waiting.length || this.view?.composing) return;
    for (const action of this.waiting.splice(0)) action();
  }
  /** At once, or when the input method is done. */
  private whenCalm(action: () => void): void {
    if (this.view?.composing) this.waiting.push(action);
    else action();
  }

  replace(document: EditorDocument): void {
    this.whenCalm(() => {
      const { doc, schema, tr } = this.state;
      const next = docOf(schema, withFeatures(document, this.features).children);
      const start = doc.content.findDiffStart(next.content);
      if (start === null) return;
      let { a, b } = doc.content.findDiffEnd(next.content)!;
      const overlap = start - Math.min(a, b);
      if (overlap > 0) [a, b] = [a + overlap, b + overlap];
      this.dispatch(closeHistory(tr).replace(start, a, next.slice(start, b)));
    });
  }
  open(document: EditorDocument): void {
    this.whenCalm(() => {
      this.state = this.stateFor(this.state.schema, document);
      this.view?.updateState(this.state);
      this.owner.onChange(this.document());
    });
  }
  insert(document: EditorDocument): void {
    this.whenCalm(() => {
      const nodes = nodesOf(this.state.schema, withFeatures(document, this.features).children);
      const isLine = nodes.length === 1 && nodes[0].type.name === "paragraph";
      const content = this.state.schema.nodes.doc.create(null, nodes).content;
      this.dispatch(closeHistory(this.state.tr).replaceSelection(new Slice(content, isLine ? 1 : 0, isLine ? 1 : 0)).scrollIntoView());
    });
  }

  // Commands

  status(command: EditorCommand): CommandStatus {
    if (!this.config?.isEditable) return { ...statusOf(this.state, command), isEnabled: false };
    const status = statusOf(this.state, command);
    return command === "picture" ? { ...status, isEnabled: status.isActive || (this.config.pictures !== undefined && this.state.schema.nodes.picture !== undefined) } : status;
  }
  run(command: EditorCommand): boolean {
    if (!this.config?.isEditable) return false;
    if (command === "link" || command === "picture") {
      const { isActive, isEnabled } = this.status(command);
      if (command === "link" ? isEnabled : isActive) this.owner.onAsk(command);
      return isEnabled;
    }
    return commandFor(this.state.schema, command)?.(this.state, (tr) => this.dispatch(command === "undo" || command === "redo" ? tr : closeHistory(tr)), this.view ?? undefined) ?? false;
  }
  /** Nobody has seen or heard a button, so a screen reader is told what happened. */
  private runByKey(command: EditorCommand): boolean {
    // Even when it does nothing now, the browser must not do something of its own: Mod+[ goes back to the page before.
    if (!this.run(command) || !this.config || command === "link") return true;
    const { words } = this.config;
    const isToggle = !["undo", "redo", "clear", "indent", "outdent", "divider", "paragraph"].includes(command);
    this.say(isToggle ? (this.status(command).isActive ? words.on : words.off)(words[command]) : words[command]);
    return true;
  }
  private say(text: string): void { this.owner.onSpeak(text); }

  link(): LinkInfo { return linkAt(this.state); }
  setLink(href: string | null, text?: string): void {
    if (!this.config?.isEditable || (href !== null && !isAllowedAddress(href, this.schemaView.schemes))) return;
    const tr = linkTransaction(this.state, href, text);
    if (tr) this.dispatch(closeHistory(tr).scrollIntoView());
    this.say(href === null ? this.config.words.linkRemoved : this.config.words.linkAdded);
  }

  focus(point?: { x: number; y: number }): void {
    const at = point && this.view?.posAtCoords({ left: point.x, top: point.y });
    if (at) this.dispatch(this.state.tr.setSelection(Selection.near(this.state.doc.resolve(at.pos))));
    this.view?.focus();
  }

  // Pictures

  private selectedPicture() {
    const { selection, schema } = this.state;
    return selection instanceof NodeSelection && selection.node.type === schema.nodes.picture ? { node: selection.node, pos: selection.from } : null;
  }
  picture(): PictureInfo | null {
    const attrs = this.selectedPicture()?.node.attrs;
    return attrs ? { src: this.uploads.get(attrs.upload)?.preview ?? attrs.src, contentDescription: attrs.contentDescription, isUploading: !attrs.src } : null;
  }
  describePicture(contentDescription: string): void {
    const picture = this.selectedPicture();
    if (!picture || !this.config?.isEditable) return;
    const tr = closeHistory(this.state.tr).setNodeMarkup(picture.pos, null, { ...picture.node.attrs, contentDescription: contentDescription.trim() });
    this.dispatch(tr.setSelection(NodeSelection.create(tr.doc, picture.pos)));
  }
  addPictures(files: Iterable<File>, at?: number): void {
    const { picture } = this.state.schema.nodes;
    if (!picture || !this.config?.pictures || !this.config.isEditable) return;
    const { words } = this.config;
    const { added, refused } = this.uploads.add(files);
    if (refused.length) this.say(words.pictureRefused(refused.join(", ")));
    this.whenCalm(() => {
      if (at !== undefined) this.dispatch(this.state.tr.setSelection(Selection.near(this.state.doc.resolve(Math.min(at, this.state.doc.content.size)))));
      let isFirst = true;
      for (const { id } of added) {
        insertBlock(picture.create({ upload: id }))(this.state, (tr) => this.dispatch(isFirst ? closeHistory(tr) : tr));
        isFirst = false;
      }
      if (added.length && !refused.length) this.say(words.pictureAdded);
    });
  }
  hasUploads(): boolean { return pendingPictures(this.state.doc, this.uploads).length > 0; }
  private showUploads(): void {
    for (const picture of this.pictures) picture.show();
    this.whenCalm(() => {
      const tr = settlePictures(this.state, this.uploads);
      if (tr) this.dispatch(tr);
      else this.owner.onChange(null);
    });
  }

  // What people do on the page

  private pasteOptions(): PasteOptions {
    return { schema: this.state.schema, features: this.features, limits: this.config!.limits, remotePictures: this.config!.remotePictures };
  }
  private beforeKey(event: KeyboardEvent): boolean {
    if (event.isComposing || event.keyCode === 229) return false;
    // Without a look, as Shift does it in most programs.
    this.isPlainPaste = event.shiftKey && event.key.toLowerCase() === "v";
    if (event.key === "Escape") this.hasEscaped = true;
    else if (event.key !== "Tab" && event.key !== "Shift") this.hasEscaped = false;
    if (!this.config?.onKeyEvent?.(event)) return false;
    event.preventDefault();
    return true;
  }
  private openLink(view: EditorView, pos: number, event: MouseEvent): boolean {
    if (!(event.metaKey || event.ctrlKey)) return false;
    const href = view.state.schema.marks.link?.isInSet(view.state.doc.resolve(pos).marks())?.attrs.href;
    if (!href || !isAllowedAddress(href, this.schemaView.schemes)) return false;
    window.open(href, "_blank", "noopener,noreferrer");
    return true;
  }
  /** A press below the last block begins a new line there, when that is a picture, a table, or code. */
  private belowText(view: EditorView, event: MouseEvent): boolean {
    this.hasEscaped = false;
    const last = view.dom.lastElementChild;
    const { doc, schema } = view.state;
    if (!this.config?.isEditable || event.button || event.target !== view.dom || !last || event.clientY <= last.getBoundingClientRect().bottom || doc.lastChild!.type === schema.nodes.paragraph) return false;
    event.preventDefault();
    const tr = view.state.tr.insert(doc.content.size, schema.nodes.paragraph.create());
    this.dispatch(tr.setSelection(TextSelection.create(tr.doc, tr.doc.content.size - 1)));
    view.focus();
    return true;
  }
  private copy(event: ClipboardEvent): boolean {
    const { selection } = this.state;
    if (!event.clipboardData || selection.empty) return false;
    event.preventDefault();
    writeSelection(this.state, event.clipboardData);
    if (event.type === "cut" && this.config?.isEditable) this.dispatch(this.state.tr.deleteSelection().scrollIntoView().setMeta("uiEvent", "cut"));
    return true;
  }
  /** Nothing is left to the browser, which would put strange HTML right onto the page. */
  private paste(event: ClipboardEvent): boolean {
    event.preventDefault();
    const data = event.clipboardData;
    if (!data || !this.config?.isEditable) return true;
    const files = [...data.files];
    if (files.length && this.config.pictures && !data.getData("text/plain")) {
      this.addPictures(files);
      return true;
    }
    // Gone as soon as this event is over.
    const { schema, selection } = this.state;
    const isInCode = selection.$from.parent.type.spec.code && selection.$from.sameParent(selection.$to);
    const text = data.getData("text/plain");
    const address = !selection.empty && schema.marks.link ? addressFrom(data, this.schemaView.schemes) : null;
    const slice = isInCode || address ? null : sliceFrom(data, this.pasteOptions(), this.isPlainPaste);
    this.whenCalm(() => {
      const tr = closeHistory(this.state.tr);
      if (isInCode) tr.insertText(text.replace(/\r\n?/g, "\n"));
      else if (address) tr.addMark(this.state.selection.from, this.state.selection.to, schema.marks.link.create({ href: address }));
      else if (slice) tr.replaceSelection(slice);
      else return;
      this.dispatch(tr.scrollIntoView().setMeta("paste", true).setMeta("uiEvent", "paste"));
      // Whatever is typed next can be undone without the paste.
      this.dispatch(closeHistory(this.state.tr));
    });
    return true;
  }
  private drop(view: EditorView, event: DragEvent): boolean {
    // From this very editor: the engine moves it.
    if (view.dragging) return !this.config?.isEditable;
    event.preventDefault();
    const data = event.dataTransfer;
    if (!data || !this.config?.isEditable) return true;
    const at = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos ?? this.state.doc.content.size;
    if (data.files.length && !data.getData("text/plain") && !data.getData("text/html")) {
      this.addPictures(data.files, at);
      return true;
    }
    const slice = sliceFrom(data, this.pasteOptions(), false);
    if (!slice) return true;
    this.dispatch(this.state.tr.setSelection(Selection.near(this.state.doc.resolve(at))));
    this.dispatch(closeHistory(this.state.tr).replaceSelection(slice).setMeta("paste", true).setMeta("uiEvent", "drop"));
    view.focus();
    return true;
  }
}

export const createEngine: CreateEngine = (owner, document, features) => new ProseMirrorEngine(owner, document, features);
