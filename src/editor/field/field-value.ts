import { documentFromText, documentLength } from "../document/document-text.ts";
import { documentFromMarkdown } from "../document/from-markdown.ts";
import { documentOf } from "../document/document-of.ts";
import type { EditorDocument } from "../document/nodes.ts";
import { readDocument, type ReadDocumentOptions } from "../document/read-document.ts";
import { writeDocument } from "../document/write-document.ts";
import type { FormMessage, Rule } from "../../forms/form-rules.ts";

const isWritten = (value: string): boolean => /^\s*\{\s*"/.test(value) && value.includes('"document"');

/** The last text that an editor has written, so a rule that asks for it at every letter does not read it again. */
let last: { value: string; document: EditorDocument } | undefined;
export const valueOf = (document: EditorDocument): string => {
  const value = writeDocument(document);
  last = { value, document };
  return value;
};
/** A value of a field as a document. Text that no editor has written, such as from a <textarea> that was there before, is taken as it is. */
export const documentOfValue = (value: string, options?: ReadDocumentOptions): EditorDocument => {
  if (value === last?.value) return last.document;
  if (!value.trim()) return documentOf([]);
  return isWritten(value) ? readDocument(value, options).document : documentFromText(value);
};

/**
 * What a field with an editor has sent, for an action on the server. That is JSON, or a text in Markdown from people whose browser runs no JavaScript:
 * they get a plain field. Everything in it is checked.
 *
 *   const body = documentFromField(values.body);
 */
export const documentFromField = (value: string, options?: ReadDocumentOptions): EditorDocument =>
  (isWritten(value) || !value.trim() ? readDocument(value, options).document : documentFromMarkdown(value, options));

/** Rules for a field with an editor. For one that must not be empty there is `Rules.required()`, as for every other field. */
export const EditorRules = {
  /** How many letters people have written. `Rules.length()` would count the JSON. */
  length: ({ min = 0, max = Infinity }: { min?: number; max?: number }, message: FormMessage): Rule<string> => (value) => {
    if (!value) return null;
    const length = documentLength(documentOfValue(value));
    return (length < min || length > max) && message;
  },
};
