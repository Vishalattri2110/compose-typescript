import type { EditorBlock, EditorDocument } from "./nodes.ts";

/** Blocks that nobody has changed stay the same objects, so a long text is not written anew for each letter. */
const written = new WeakMap<EditorBlock, string>();
const jsonOf = (block: EditorBlock): string => {
  let json = written.get(block);
  if (json === undefined) written.set(block, json = JSON.stringify(block));
  return json;
};

/** A document as JSON, for a database or for a field of a form. An empty one is "", so `Rules.required()` can tell. readDocument() reads it. */
export const writeDocument = ({ type, version, children }: EditorDocument): string =>
  (children.length ? `{"type":${JSON.stringify(type)},"version":${version},"children":[${children.map(jsonOf).join(",")}]}` : "");
