import type { Node } from "prosemirror-model";
import type { EditorState as EngineState, Transaction } from "prosemirror-state";
import { checkFiles } from "../../files/picked-files.ts";
import type { UploadHandle } from "../../files/types.ts";
import { snapshotFlow } from "../../runtime/state-flow.ts";
import { IMAGE_SCHEMES, isAllowedAddress } from "../../markdown/content/safe-addresses.ts";
import { EDITOR_PICTURE_TYPES, type EditorPictures, type EditorPictureAddress } from "../state/pictures.ts";

export interface PictureUpload {
  readonly id: string;
  readonly file: File;
  /** The picture as it lies on this computer, which is shown until the page is left. So nothing flickers when it has arrived. */
  readonly preview: string;
  status: "waiting" | "failed" | "done";
  progress: number;
  address: EditorPictureAddress | null;
}
interface Work extends PictureUpload {
  handle: UploadHandle<unknown> | null;
  stop: AbortController;
}

/** The files of one editor on their way. They outlast the editor on the page, and pictures that are gone and come back with "undo". */
export class PictureUploads {
  private readonly works = new Map<string, Work>();
  private last = 0;
  constructor(private readonly options: () => EditorPictures | undefined, private readonly onChange: (upload: PictureUpload) => void) {}

  get(id: string | null): PictureUpload | undefined { return id === null ? undefined : this.works.get(id); }
  get isUsed(): boolean { return this.works.size > 0; }

  /** Takes the files that are pictures. The others are named, so nobody waits for them. */
  add(files: Iterable<File>): { added: PictureUpload[]; refused: string[] } {
    const options = this.options();
    if (!options) return { added: [], refused: [] };
    const { files: good, rejected } = checkFiles(files, { accept: options.accept ?? EDITOR_PICTURE_TYPES, maxBytes: options.maxBytes });
    const added = good.map((file) => {
      const work: Work = { id: `picture-${++this.last}`, file, preview: URL.createObjectURL(file), status: "waiting", progress: 0, address: null, handle: null, stop: new AbortController() };
      this.works.set(work.id, work);
      void this.send(work);
      return work;
    });
    return { added, refused: rejected.map(({ file }) => file.name) };
  }
  retry(id: string): void {
    const work = this.works.get(id);
    if (!work || work.status !== "failed") return;
    Object.assign(work, { status: "waiting", progress: 0 });
    this.onChange(work);
    // What went wrong may have been the preparing, and then there is nothing to go on with.
    if (work.handle && work.handle.status !== "done") work.handle.retry();
    else void this.send(work);
  }
  cancel(id: string): void {
    const work = this.works.get(id);
    if (!work || work.status !== "waiting") return;
    work.handle?.cancel();
  }
  dispose(): void {
    for (const work of this.works.values()) {
      work.stop.abort();
      if (work.status === "waiting") work.handle?.cancel();
      URL.revokeObjectURL(work.preview);
    }
    this.works.clear();
  }

  private async send(work: Work): Promise<void> {
    const { signal } = work.stop;
    const options = this.options();
    if (!options) return;
    let size: { width: number; height: number } | undefined;
    try {
      const prepared = options.prepare ? await options.prepare(work.file, { signal }) : { file: work.file };
      signal.throwIfAborted();
      size = prepared.after;
      work.handle = options.uploads.add(prepared.file);
      for await (const { status, progress, result } of snapshotFlow(() => ({ status: work.handle!.status, progress: work.handle!.progress, result: work.handle!.result }), signal)) {
        if (status === "done") {
          this.finish(work, options.address(result), size);
          return;
        }
        this.set(work, status === "failed" || status === "cancelled" ? "failed" : "waiting", progress);
      }
    } catch {
      if (!signal.aborted) this.set(work, "failed", 0);
    }
  }
  private finish(work: Work, given: string | EditorPictureAddress, size?: { width: number; height: number }): void {
    const address = typeof given === "string" ? { src: given } : given;
    if (!address?.src || !isAllowedAddress(address.src, IMAGE_SCHEMES)) throw new Error("The address of a picture has to begin with http or https, or lead to this site.");
    work.address = { ...size, ...address };
    this.set(work, "done", 1);
  }
  private set(work: Work, status: Work["status"], progress: number): void {
    if (work.status === status && work.progress === progress) return;
    Object.assign(work, { status, progress });
    this.onChange(work);
  }
}

/** Places of the pictures whose files are still on their way. */
export const pendingPictures = (doc: Node, uploads: PictureUploads): { node: Node; pos: number; upload: PictureUpload | undefined }[] => {
  const pending: { node: Node; pos: number; upload: PictureUpload | undefined }[] = [];
  if (uploads.isUsed) {
    doc.descendants((node, pos) => {
      if (node.type.name === "picture" && !node.attrs.src) pending.push({ node, pos, upload: uploads.get(node.attrs.upload) });
      return !node.isTextblock;
    });
  }
  return pending;
};
/** Writes the addresses of pictures that have arrived. It is no step to undo, and it also finds one that "undo" has brought back. */
export const settlePictures = (state: EngineState, uploads: PictureUploads): Transaction | null => {
  const done = pendingPictures(state.doc, uploads).filter(({ upload }) => upload?.address);
  if (!done.length) return null;
  const tr = state.tr;
  for (const { node, pos, upload } of done) {
    const { src, width, height } = upload!.address!;
    tr.setNodeMarkup(pos, null, { ...node.attrs, src, width: width ?? node.attrs.width, height: height ?? node.attrs.height });
  }
  return tr.setMeta("addToHistory", false);
};
