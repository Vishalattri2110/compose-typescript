import type { MarkdownDocument, MarkdownOptions } from "./nodes.ts";
import { DocumentReader } from "./parser/document-reader.ts";

/**
 * Reads a text in Markdown: CommonMark, and from GitHub tables, task lists, `~~lines through the text~~`, and addresses without `<` and `>`.
 * In load() the browser needs no parser, because only the result is sent. A page that is exported runs load() once, while building.
 *
 *   export const load = async () => ({ article: parseMarkdown(await readFile("article.md", "utf8")) });
 */
export const parseMarkdown = (text: string, options?: MarkdownOptions): MarkdownDocument => new DocumentReader(options).read(text);
