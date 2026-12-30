import { remember } from "../runtime/remember.ts";
import type { MarkdownDocument, MarkdownOptions } from "./nodes.ts";
import { DocumentReader } from "./parser/document-reader.ts";

export interface RememberMarkdownOptions extends MarkdownOptions {
  /** More is still coming, such as the answer of an AI. Marks that are not finished then do not appear as signs and go away again. Default: false */
  isGrowing?: boolean;
}

/**
 * Reads a text in the browser, for one that people write or that arrives while it is shown. When the text only got longer, what is finished stays as it
 * is, and only the last block is read and drawn again:
 *
 *   Markdown(rememberMarkdown(answer.value, { isGrowing: isAnswering.value }));
 *
 * A text that load() knows needs no parser in the browser: use parseMarkdown() there.
 */
export const rememberMarkdown = (text: string, options: RememberMarkdownOptions = {}): MarkdownDocument => {
  const { isGrowing = false, entities, linksAddresses, idPrefix, maxLength, maxDepth, maxCells, maxReferenceLength, maxNodes } = options;
  const reader = remember(entities, linksAddresses, idPrefix, maxLength, maxDepth, maxCells, maxReferenceLength, maxNodes,
    () => new DocumentReader({ entities, linksAddresses, idPrefix, maxLength, maxDepth, maxCells, maxReferenceLength, maxNodes }));
  return remember(reader, text, isGrowing, () => reader.read(text, isGrowing));
};
