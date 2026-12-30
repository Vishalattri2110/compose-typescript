import { BasicMarkdown, type BasicMarkdownProps, type MarkdownContentProps } from "../../markdown/content/basic-markdown.ts";
import type { MarkdownDocument } from "../../markdown/nodes.ts";
import { remember } from "../../runtime/remember.ts";
import type { EditorDocument } from "../document/nodes.ts";
import { documentNodes } from "./document-nodes.ts";

export interface EditorContentProps extends MarkdownContentProps {
  /** Goes before the id of every heading. For two texts on one page, and for texts from strangers, whose headings could otherwise take an id of the page. */
  idPrefix?: string;
}
/** The document as the elements that `Markdown` of every design system can show. It is checked here once more, so nothing that was not read first can do harm. */
export const rememberEditorContent = (document: EditorDocument, idPrefix?: string): MarkdownDocument => remember(document, idPrefix, () => documentNodes(document, idPrefix));

/**
 * Shows a saved text, without a look and without any code of the editor:
 *
 *   export const load = async ({ params }) => ({ body: readDocument((await db.article(params.id)).body).document });
 *   BasicEditorContent(data.body);
 *
 * It is made of the same elements as BasicMarkdown, and takes the same options.
 */
export const BasicEditorContent = (document: EditorDocument, { idPrefix, ...props }: BasicMarkdownProps & EditorContentProps = {}): void => BasicMarkdown(rememberEditorContent(document, idPrefix), props);
