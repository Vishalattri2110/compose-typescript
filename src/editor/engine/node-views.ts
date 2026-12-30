import type { Node } from "prosemirror-model";
import { NodeSelection } from "prosemirror-state";
import type { EditorView, NodeView, NodeViewConstructor } from "prosemirror-view";
import type { PartLook } from "../content/editor-look.ts";
import type { EditorTable } from "../document/nodes.ts";
import type { EngineConfig } from "../state/engine-contract.ts";
import type { PictureUpload, PictureUploads } from "./pictures.ts";

export interface ViewContext {
  config: () => EngineConfig;
  uploads: PictureUploads;
  onAsk: () => void;
}
const make = <T extends keyof HTMLElementTagNameMap>(tag: T, look: PartLook = {}, ...children: (HTMLElement | string)[]): HTMLElementTagNameMap[T] => {
  const el = document.createElement(tag);
  for (const [name, value] of Object.entries(look)) if (value !== undefined) el.setAttribute(name, value);
  el.append(...children);
  return el;
};
type Position = () => number | undefined;

/** An item with a box. The box is out of the order of Tab, because Mod+Enter does the same from the text. */
class TaskView implements NodeView {
  readonly dom: HTMLElement;
  readonly contentDOM: HTMLElement;
  private readonly box: HTMLInputElement;
  constructor(node: Node, view: EditorView, getPos: Position, { config }: ViewContext) {
    const { look, words } = config();
    this.box = make("input", { ...look.parts.checkbox, type: "checkbox", tabindex: "-1" });
    this.contentDOM = make("div", look.parts.item);
    this.dom = make("li", { ...look.parts.task, "data-k-task": "" }, make("span", { contenteditable: "false" }, this.box), this.contentDOM);
    // Pressing it leaves the cursor and the keyboard of a phone where they are.
    this.box.addEventListener("mousedown", (e) => e.preventDefault());
    this.box.addEventListener("click", (e) => {
      const pos = getPos();
      if (!view.editable || pos === undefined) return e.preventDefault();
      view.dispatch(view.state.tr.setNodeMarkup(pos, null, { isChecked: this.box.checked }));
    });
    this.words = words.done;
    this.show(node);
  }
  private readonly words: string;
  private show(node: Node): void {
    this.box.checked = node.attrs.isChecked === true;
    // The mark that style sheets and other programs can see.
    this.box.toggleAttribute("checked", this.box.checked);
    this.box.setAttribute("aria-label", node.firstChild?.textContent.slice(0, 200) || this.words);
  }
  update(node: Node): boolean {
    if (node.type.name !== "item" || node.attrs.isChecked === null) return false;
    this.show(node);
    return true;
  }
  stopEvent(event: Event): boolean { return event.target === this.box; }
  ignoreMutation(mutation: MutationRecord | { type: "selection"; target: globalThis.Node }): boolean {
    return mutation.type !== "selection" && !this.contentDOM.contains(mutation.target);
  }
}

/** A picture with what there is to say about it: how far it is on its way, that it has failed, or that nobody has described it. */
class PictureView implements NodeView {
  readonly dom: HTMLElement;
  private readonly image: HTMLImageElement;
  private status: HTMLElement | null = null;
  private shown = "";
  constructor(private node: Node, private readonly view: EditorView, private readonly getPos: Position, private readonly context: ViewContext) {
    const { look } = context.config();
    this.image = make("img", { ...look.parts.image, draggable: "false" });
    this.dom = make("figure", { ...look.parts.picture, "data-k-picture": "" }, this.image);
    this.show();
  }
  update(node: Node): boolean {
    if (node.type.name !== "picture") return false;
    this.node = node;
    this.show();
    return true;
  }
  /** Also called when only the upload has changed. */
  show(): void {
    const { src, contentDescription, width, height, upload: id } = this.node.attrs;
    const upload = this.context.uploads.get(id);
    const source = upload?.preview ?? src;
    if (source && this.image.getAttribute("src") !== source) this.image.src = source;
    this.image.alt = contentDescription;
    for (const [name, value] of [["width", width], ["height", height]] as const) if (value) this.image.setAttribute(name, String(value)); else this.image.removeAttribute(name);
    const state = src ? "there" : upload?.status === "waiting" ? "sending" : "failed";
    const { words, look, isEditable, pictures } = this.context.config();
    const button = (name: string, text: string, action: () => void) => {
      const el = make("button", { ...look.parts.pictureButton, type: "button", "data-action": name }, text);
      el.addEventListener("mousedown", (e) => e.preventDefault());
      el.addEventListener("click", action);
      return el;
    };
    const next = `${state} ${isEditable} ${Boolean(contentDescription)} ${Boolean(pictures)}`;
    if (next !== this.shown) {
      this.shown = next;
      this.status?.remove();
      const part = (...children: (HTMLElement | string)[]) => make("div", { ...look.parts.pictureStatus, contenteditable: "false", "data-state": state }, ...children);
      if (state === "sending") this.status = part(make("div", { role: "progressbar", "aria-valuemin": "0", "aria-valuemax": "100", "data-k-progress": "" }, make("div")), make("span"));
      else if (state === "failed") this.status = part(make("span", { role: "alert" }, words.pictureFailed), ...(upload ? [button("retry", words.tryAgain, () => this.context.uploads.retry(id))] : []), button("remove", words.removePicture, () => this.remove()));
      else this.status = isEditable && !contentDescription ? part(button("describe", words.describePicture, () => this.describe())) : null;
      if (this.status) this.dom.append(this.status);
    }
    if (state === "sending" && this.status) this.showProgress(upload!, words.uploading);
  }
  private showProgress({ progress }: PictureUpload, words: (percent: number) => string): void {
    const percent = Math.round(progress * 100);
    const [bar, text] = this.status!.children as unknown as [HTMLElement, HTMLElement];
    bar.setAttribute("aria-valuenow", String(percent));
    bar.setAttribute("aria-label", words(percent));
    (bar.firstElementChild as HTMLElement).style.inlineSize = `${percent}%`;
    if (text.textContent !== words(percent)) text.textContent = words(percent);
  }
  private select(): number | undefined {
    const pos = this.getPos();
    if (pos !== undefined) this.view.dispatch(this.view.state.tr.setSelection(NodeSelection.create(this.view.state.doc, pos)));
    return pos;
  }
  private describe(): void { if (this.select() !== undefined) this.context.onAsk(); }
  private remove(): void {
    const pos = this.getPos();
    if (pos === undefined) return;
    this.context.uploads.cancel(this.node.attrs.upload);
    this.view.dispatch(this.view.state.tr.delete(pos, pos + this.node.nodeSize));
    this.view.focus();
  }
  stopEvent(event: Event): boolean { return this.status?.contains(event.target as globalThis.Node) ?? false; }
  ignoreMutation(): boolean { return true; }
}

/** A table from a saved text. It is shown and kept as it is, and can be taken away as a whole. */
class TableView implements NodeView {
  readonly dom: HTMLElement;
  constructor(node: Node, { config }: ViewContext) {
    const { parts } = config().look;
    const { rows, align } = node.attrs.table as EditorTable;
    this.dom = make("div", { ...parts.tableFrame, "data-k-table": "" }, make("table", parts.table, make("tbody", {}, ...rows.map((cells, row) => make("tr", {}, ...cells.map((cell, column) => {
      const el = make(row ? "td" : "th", row ? parts.cell : parts.headCell, cell.map((part) => (part.type === "text" ? part.text : " ")).join(""));
      if (align[column]) el.style.textAlign = align[column];
      return el;
    }))))));
  }
  ignoreMutation(): boolean { return true; }
}

export const nodeViews = (context: ViewContext, pictures: Set<PictureView>): Record<string, NodeViewConstructor> => ({
  item: (node, view, getPos) => {
    if (node.attrs.isChecked !== null) return new TaskView(node, view, getPos, context);
    const dom = make("li", context.config().look.parts.item);
    return { dom, contentDOM: dom, update: (next) => next.type === node.type && next.attrs.isChecked === null };
  },
  picture: (node, view, getPos) => {
    const picture = new PictureView(node, view, getPos, context);
    pictures.add(picture);
    return Object.assign(picture, { destroy: () => pictures.delete(picture) });
  },
  table: (node) => new TableView(node, context),
});
export type { PictureView };
