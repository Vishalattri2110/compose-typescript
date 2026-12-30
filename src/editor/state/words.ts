import type { EditorCommand } from "./commands.ts";

/** Everything that an editor says, on its buttons and to screen readers. The defaults are in English. */
export interface EditorWords extends Record<EditorCommand, string> {
  /** The name of the toolbar. */
  toolbar: string;
  /** The name of the menu for paragraphs and headings. */
  blockType: string;
  /** Said after a shortcut, such as "Bold on". */
  on: (name: string) => string;
  off: (name: string) => string;
  linkAdded: string;
  linkRemoved: string;
  linkDialog: string;
  linkAddress: string;
  linkText: string;
  /** Shown when the address is not allowed. */
  linkWrong: string;
  removeLink: string;
  pictureDialog: string;
  /** The label of the field for `contentDescription`. */
  pictureDescription: string;
  pictureHelp: string;
  /** On a picture that nobody has described yet. */
  describePicture: string;
  pictureAdded: string;
  pictureFailed: string;
  /** Files that are no pictures, or are too large. */
  pictureRefused: (names: string) => string;
  uploading: (percent: number) => string;
  tryAgain: string;
  removePicture: string;
  done: string;
  notDone: string;
  apply: string;
  cancel: string;
  /** Read aloud when people come into the text, because Tab can do something else in a list. */
  leaveHint: string;
  /** When the code of the editor could not be downloaded. The text can still be read. */
  notLoaded: string;
}
export type EditorLabels = Partial<EditorWords>;

export const ENGLISH: EditorWords = {
  toolbar: "Formatting", blockType: "Text style",
  bold: "Bold", italic: "Italic", underline: "Underline", strike: "Strikethrough", code: "Code", link: "Link", paragraph: "Paragraph",
  heading1: "Heading 1", heading2: "Heading 2", heading3: "Heading 3", heading4: "Heading 4", heading5: "Heading 5", heading6: "Heading 6",
  quote: "Quote", bulletList: "Bullet list", numberedList: "Numbered list", taskList: "Task list", codeBlock: "Code block", divider: "Divider", picture: "Picture", table: "Table",
  indent: "Increase indent", outdent: "Decrease indent", clear: "Clear formatting", undo: "Undo", redo: "Redo",
  on: (name) => `${name} on`, off: (name) => `${name} off`,
  linkAdded: "Link added", linkRemoved: "Link removed", linkDialog: "Link", linkAddress: "Address", linkText: "Text", linkWrong: "This address cannot be used. Try one that begins with https://.", removeLink: "Remove link",
  pictureDialog: "Describe this picture", pictureDescription: "Description", pictureHelp: "For people who cannot see the picture. Leave it empty when the picture says nothing.", describePicture: "Add description",
  pictureAdded: "Picture added", pictureFailed: "The picture could not be sent.", pictureRefused: (names) => `This cannot be added: ${names}`, uploading: (percent) => `Sending, ${percent}%`, tryAgain: "Try again", removePicture: "Remove",
  done: "Done", notDone: "Not done", apply: "Apply", cancel: "Cancel", leaveHint: "In a list, Tab moves the item. Press Escape and then Tab to leave the text.",
  notLoaded: "The editor could not be loaded.",
};
