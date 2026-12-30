import type { ModifierChain } from "../../style/modifier.ts";
import type { EditorHeadingLevel, EditorListKind } from "../document/nodes.ts";

/** The look of what is in an editor. A function gets what it depends on. Behavior, such as `on()` and `clickable()`, does not work in there. */
export interface EditorModifiers {
  paragraph?: ModifierChain;
  heading?: ModifierChain | ((level: EditorHeadingLevel) => ModifierChain);
  quote?: ModifierChain;
  list?: ModifierChain | ((kind: EditorListKind) => ModifierChain);
  item?: ModifierChain;
  /** An item with a box in front of it. Its text is an element of its own, which has the look of `item`. */
  task?: ModifierChain;
  checkbox?: ModifierChain;
  /** A block of code. */
  code?: ModifierChain;
  /** Code within a line. */
  codeSpan?: ModifierChain;
  divider?: ModifierChain;
  link?: ModifierChain;
  /** Around the picture, its progress, and its buttons. */
  picture?: ModifierChain;
  image?: ModifierChain;
  /** Lies on a picture while it is sent, or when that has failed. */
  pictureStatus?: ModifierChain;
  /** "Try again", "Remove", and "Describe this picture". */
  pictureButton?: ModifierChain;
  /** Around a table, which scrolls where there is no room for it. */
  tableFrame?: ModifierChain;
  table?: ModifierChain;
  headCell?: ModifierChain;
  cell?: ModifierChain;
}

/** What is left of a modifier for elements that no composable makes. */
export interface PartLook {
  class?: string;
  [attribute: string]: string | undefined;
}
export type PartName = Exclude<keyof EditorModifiers, "heading" | "list"> | `heading${EditorHeadingLevel}` | `list-${EditorListKind}`;
export interface EditorLook {
  parts: Partial<Record<PartName, PartLook>>;
  /** Tells whether two of them are the same. */
  key: string;
}

const partOf = (modifier: ModifierChain | undefined): PartLook | undefined => {
  if (!modifier) return undefined;
  const { classes, attrs, style } = modifier.toProps();
  const css = Object.entries(style).map(([name, value]) => `${name}:${value}`).join(";");
  return { ...Object.fromEntries(Object.entries(attrs).filter(([, value]) => value !== null && value !== false && value !== undefined).map(([name, value]) => [name, value === true ? "" : String(value)])), ...(classes.length && { class: classes.join(" ") }), ...(css && { style: css }) };
};
/** Called while composing, because that is when classes get their rules. */
export const lookOf = ({ heading, list, ...others }: EditorModifiers): EditorLook => {
  const parts: EditorLook["parts"] = {};
  const set = (name: PartName, modifier: ModifierChain | undefined) => { const part = partOf(modifier); if (part) parts[name] = part; };
  for (const [name, modifier] of Object.entries(others)) set(name as PartName, modifier);
  for (const level of [1, 2, 3, 4, 5, 6] as const) set(`heading${level}`, typeof heading === "function" ? heading(level) : heading);
  for (const kind of ["bullet", "number", "task"] as const) set(`list-${kind}`, typeof list === "function" ? list(kind) : list);
  return { parts, key: JSON.stringify(parts) };
};
