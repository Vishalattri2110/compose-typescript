import { rememberEditorContent, type EditorContentProps as BasicProps, type EditorDocument } from "../../editor/index.ts";
import { Markdown, type MarkdownProps } from "../markdown/markdown.ts";

export interface EditorContentProps extends BasicProps, MarkdownProps {}
/**
 * Shows a text that was written in an `Editor`, without any code of the editor. It looks like `Markdown`, and takes the same options:
 *
 *   EditorContent(data.article, { headingLevel: 2 });
 */
export const EditorContent = (document: EditorDocument, { idPrefix, ...props }: EditorContentProps = {}): void => Markdown(rememberEditorContent(document, idPrefix), props);
