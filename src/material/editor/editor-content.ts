import { rememberEditorContent, type BasicEditorContentProps, type EditorDocument } from "../../editor/index.ts";
import { Markdown, type MarkdownProps } from "../markdown/markdown.ts";

export interface EditorContentProps extends MarkdownProps, Pick<BasicEditorContentProps, "idPrefix"> {}
/**
 * Shows a text that was written in an `Editor`, without any code of the editor. It looks like `Markdown`, and takes the same options:
 *
 *   EditorContent(data.article, { headingLevel: 2 });
 */
export const EditorContent = (document: EditorDocument, { idPrefix, ...props }: EditorContentProps = {}): void => Markdown(rememberEditorContent(document, idPrefix), props);
