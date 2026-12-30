/**
 * What an editor holds, and what is saved: plain data that survives JSON. It is a format of our own, so a saved text outlives the engine behind the editor.
 *
 * It can grow. New kinds of marks, blocks, and parts of a line come with a higher `version` only when an older reader would misunderstand them. One that
 * it does not know loses its look there, and never its text.
 */

/** Marks that are only on or off. */
export type EditorMarkName = "bold" | "italic" | "underline" | "strike" | "code";
export interface EditorSimpleMark {
  type: EditorMarkName;
}
export interface EditorLink {
  type: "link";
  /** Checked when it is read, see `schemes` of readDocument(). */
  href: string;
  title?: string;
}
export type EditorMark = EditorSimpleMark | EditorLink;

export interface EditorText {
  type: "text";
  text: string;
  /** In a fixed order, and left out when there are none. */
  marks?: EditorMark[];
}
/** A new line within a paragraph. */
export interface EditorLineBreak {
  type: "lineBreak";
}
export type EditorInline = EditorText | EditorLineBreak;

export interface EditorParagraph {
  type: "paragraph";
  children: EditorInline[];
}
export type EditorHeadingLevel = 1 | 2 | 3 | 4 | 5 | 6;
export interface EditorHeading {
  type: "heading";
  level: EditorHeadingLevel;
  children: EditorInline[];
}
export interface EditorQuote {
  type: "quote";
  children: EditorBlock[];
}
export interface EditorItem {
  type: "item";
  /** Only in a list of tasks. */
  isChecked?: boolean;
  children: EditorBlock[];
}
export type EditorListKind = "bullet" | "number" | "task";
export interface EditorList {
  type: "list";
  kind: EditorListKind;
  /** The first number, when that is not 1. */
  start?: number;
  items: EditorItem[];
}
export interface EditorCode {
  type: "code";
  text: string;
  /** Such as "ts". */
  language?: string;
}
export interface EditorDivider {
  type: "divider";
}
export interface EditorPicture {
  type: "picture";
  /** An address with http or https, or one on this site. Never the picture itself. */
  src: string;
  /** What stands for it. Empty when nobody has said it, or when the picture says nothing. */
  contentDescription: string;
  /** In pixels, so the page keeps its place free. */
  width?: number;
  height?: number;
}
export type EditorAlign = "start" | "center" | "end" | null;
/** The first row are the names of the columns. Every row has as many cells as that one. */
export interface EditorTable {
  type: "table";
  /** One for each column. */
  align: EditorAlign[];
  rows: EditorInline[][][];
}
export type EditorBlock = EditorParagraph | EditorHeading | EditorQuote | EditorList | EditorCode | EditorDivider | EditorPicture | EditorTable;

export interface EditorDocument {
  type: "document";
  version: 1;
  /** Empty when nothing was written. */
  children: EditorBlock[];
}

export const DOCUMENT_VERSION = 1;
export const documentOf = (children: EditorBlock[]): EditorDocument => ({ type: "document", version: DOCUMENT_VERSION, children });
