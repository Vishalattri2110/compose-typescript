import type { EditorBlock, EditorDocument } from "./nodes.ts";

export const DOCUMENT_VERSION = 1;
export const documentOf = (children: EditorBlock[]): EditorDocument => ({ type: "document", version: DOCUMENT_VERSION, children });
