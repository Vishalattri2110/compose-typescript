import { Schema, type DOMOutputSpec, type Mark, type MarkSpec, type Node, type NodeSpec } from "prosemirror-model";
import { isAllowedAddress } from "../../markdown/content/safe-addresses.ts";
import type { EditorLook, PartLook, PartName } from "../content/editor-look.ts";
import { has, hasList, levelsOf, type EditorFeatures } from "../document/features.ts";
import type { EditorHeadingLevel, EditorListKind, EditorMarkName } from "../document/nodes.ts";

/** Read each time something is drawn, so a new look needs no new schema. */
export interface SchemaView {
  look: EditorLook;
  schemes: readonly string[];
}

export const MARK_TAGS: Record<EditorMarkName, string> = { bold: "strong", italic: "em", underline: "u", strike: "del", code: "code" };
const PARSED_TAGS: Record<EditorMarkName, string[]> = { bold: ["strong", "b"], italic: ["em", "i"], underline: ["u"], strike: ["del", "s", "strike"], code: ["code"] };

/**
 * The rules for reading elements are only for what a browser itself does to the text while people type, such as when a keyboard replaces a word. What is
 * pasted and dropped never comes this way: it goes through documentFromHtml(). They still take no address that is not allowed, and no picture at all.
 */
export const createSchema = (features: EditorFeatures, view: SchemaView): Schema => {
  const part = (name: PartName, attributes: PartLook = {}): PartLook => ({ ...view.look.parts[name], ...attributes });
  const block = (tag: string, name: PartName, attributes?: PartLook): DOMOutputSpec => [tag, part(name, { dir: "auto", ...attributes }), 0];
  const levels = levelsOf(features);

  const nodes: Record<string, NodeSpec> = {
    doc: { content: "block+" },
    paragraph: { group: "block", content: "inline*", parseDOM: [{ tag: "p" }], toDOM: () => block("p", "paragraph") },
    ...(levels.length && { heading: {
      group: "block", content: "inline*", defining: true, attrs: { level: { default: levels[0], validate: "number" } },
      parseDOM: levels.map((level) => ({ tag: `h${level}`, attrs: { level } })),
      toDOM: ({ attrs }: Node) => block(`h${attrs.level}`, `heading${attrs.level as EditorHeadingLevel}`),
    } }),
    ...(has(features, "quote") && { quote: { group: "block", content: "block+", defining: true, parseDOM: [{ tag: "blockquote" }], toDOM: () => ["blockquote", part("quote"), 0] } }),
    ...((["bullet", "number", "task"] as const).some((kind) => hasList(features, kind)) && {
      list: {
        group: "block", content: "item+", attrs: { kind: { default: "bullet", validate: "string" }, start: { default: 1, validate: "number" } },
        parseDOM: [{ tag: "ul", attrs: { kind: "bullet" } }, { tag: "ol", attrs: { kind: "number" } }],
        toDOM: ({ attrs }: Node) => {
          const kind = attrs.kind as EditorListKind;
          return [kind === "number" ? "ol" : "ul", part(`list-${kind}`, { "data-kind": kind, ...(kind === "number" && attrs.start !== 1 && { start: String(attrs.start) }) }), 0];
        },
      },
      // Items of tasks are drawn by TaskView.
      item: { content: "block+", defining: true, attrs: { isChecked: { default: null } }, parseDOM: [{ tag: "li" }], toDOM: () => ["li", part("item"), 0] },
    }),
    ...(has(features, "codeBlock") && { codeBlock: {
      group: "block", content: "text*", marks: "", code: true, defining: true, attrs: { language: { default: null } }, parseDOM: [{ tag: "pre", preserveWhitespace: "full" }],
      toDOM: ({ attrs }: Node) => ["pre", part("code", { dir: "ltr", spellcheck: "false" }), ["code", { translate: "no", ...(attrs.language && { "data-language": attrs.language }) }, 0]],
    } }),
    ...(has(features, "divider") && { divider: { group: "block", parseDOM: [{ tag: "hr" }], toDOM: () => ["hr", part("divider")] } }),
    ...(has(features, "picture") && { picture: {
      group: "block", draggable: true, attrs: { src: { default: "", validate: "string" }, contentDescription: { default: "", validate: "string" }, width: { default: null }, height: { default: null }, upload: { default: null } },
      // PictureView draws it. This is what stands for it anywhere else.
      toDOM: ({ attrs }: Node) => ["figure", part("picture"), ["img", { alt: attrs.contentDescription }]],
    } }),
    ...(has(features, "table") && { table: { group: "block", attrs: { table: {} }, toDOM: () => ["div", part("tableFrame")] } }),
    text: { group: "inline" },
    lineBreak: { group: "inline", inline: true, selectable: false, linebreakReplacement: true, parseDOM: [{ tag: "br" }], toDOM: () => ["br"] },
  };

  const marks: Record<string, MarkSpec> = {
    ...(has(features, "link") && { link: {
      attrs: { href: { validate: "string" }, title: { default: null } }, inclusive: false,
      parseDOM: [{ tag: "a[href]", getAttrs: (el: HTMLElement) => { const href = el.getAttribute("href")!; return isAllowedAddress(href, view.schemes) && { href, title: el.getAttribute("title") }; } }],
      toDOM: ({ attrs }: Mark) => ["a", part("link", { href: attrs.href, title: attrs.title || attrs.href, rel: "noopener noreferrer nofollow" }), 0],
    } }),
    ...Object.fromEntries((Object.keys(MARK_TAGS) as EditorMarkName[]).filter((name) => has(features, name)).map((name): [string, MarkSpec] => [name, {
      parseDOM: PARSED_TAGS[name].map((tag) => ({ tag })),
      ...(name === "code" && { code: true }),
      toDOM: () => (name === "code" ? ["code", part("codeSpan", { translate: "no", dir: "ltr" }), 0] : [MARK_TAGS[name], 0]),
    }])),
  };
  return new Schema({ nodes, marks });
};
