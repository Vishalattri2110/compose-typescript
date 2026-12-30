import type { EditorMark, EditorMarkName } from "../document/nodes.ts";

/** Only what is asked for here is looked at. No style and no class ever gets into a document. */
export const styleOf = (el: Element): CSSStyleDeclaration | undefined => (el as HTMLElement).style as CSSStyleDeclaration | undefined;
const rawStyle = (el: Element): string => el.getAttribute("style") ?? "";

const TAG_MARKS: Record<string, EditorMarkName> = {
  B: "bold", STRONG: "bold", I: "italic", EM: "italic", CITE: "italic", DFN: "italic", VAR: "italic", U: "underline", INS: "underline", S: "strike", STRIKE: "strike", DEL: "strike",
  CODE: "code", KBD: "code", SAMP: "code", TT: "code",
};

/** The marks of what is inside, after those around it. A style wins over the tag: Google Docs puts everything into a `<b>` that is not bold. */
export const marksIn = (el: Element, around: readonly EditorMark[]): readonly EditorMark[] => {
  const names = new Map(around.map((mark) => [mark.type, mark]));
  const set = (type: EditorMarkName, isOn: boolean) => { if (isOn) names.set(type, { type }); else names.delete(type); };
  const own = TAG_MARKS[el.tagName];
  if (own) set(own, true);
  const style = styleOf(el);
  if (!style || !el.hasAttribute("style")) return [...names.values()];
  const { fontWeight, fontStyle } = style;
  if (fontWeight) set("bold", /^(bold|bolder)$/.test(fontWeight) || Number(fontWeight) >= 600);
  if (fontStyle) set("italic", /^(italic|oblique)/.test(fontStyle));
  const line = `${style.textDecoration} ${style.textDecorationLine}`;
  if (/line-through/.test(line)) set("strike", true);
  if (/underline/.test(line)) set("underline", true);
  return [...names.values()];
};

/** In code editors, spaces and lines count and the letters are equally wide. */
export const isCodeStyle = (el: Element): boolean => /white-space\s*:\s*(pre|break-spaces)/i.test(rawStyle(el)) && /font-family\s*:[^;]*(mono|menlo|consolas|courier|fira code|cascadia|hack)/i.test(rawStyle(el));
export const keepsSpaces = (el: Element): boolean | undefined => {
  const [, value] = /white-space\s*:\s*([\w-]+)/i.exec(rawStyle(el)) ?? [];
  return value === undefined ? undefined : /^(pre|pre-wrap|break-spaces|pre-line)$/i.test(value);
};
export const isHidden = (el: Element): boolean => el.hasAttribute("hidden") || /(^|;)\s*(display\s*:\s*none|visibility\s*:\s*hidden|mso-hide\s*:\s*all)/i.test(rawStyle(el));

/** Word writes lists as paragraphs, and says in a style of its own which list and which level they belong to. */
export const wordListLevel = (el: Element): number | undefined => {
  const [, level] = /mso-list\s*:[^;]*?\blevel(\d)/i.exec(rawStyle(el)) ?? [];
  return level ? Number(level) : undefined;
};
export const isWordSign = (el: Element): boolean => /mso-list\s*:\s*ignore/i.test(rawStyle(el));
