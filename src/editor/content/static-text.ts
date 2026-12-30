import { emit, key, type Content } from "../../runtime/composer.ts";
import { isBranch, isCodeText, markTree, type MarkPart } from "../document/mark-tree.ts";
import type { EditorBlock, EditorDocument, EditorInline, EditorItem } from "../document/nodes.ts";
import type { EditorLook, PartLook, PartName } from "./editor-look.ts";

const propsOf = ({ class: names, style, ...attrs }: PartLook = {}) => ({ attrs: { ...attrs, ...(style && { style }) }, ...(names && { classes: names.split(" ") }) });
const TAGS = { bold: "strong", italic: "em", underline: "u", strike: "del" } as const;

/**
 * The text as the engine draws it, element for element, from composables. An exported page has it before any script has run, and nothing moves when the
 * engine takes its place. Links lead nowhere here either, as in the editor.
 */
export const StaticText = ({ children }: EditorDocument, look: EditorLook): void => {
  const part = (name: PartName, attributes: PartLook = {}) => propsOf({ ...look.parts[name], ...attributes });
  const Line = (parts: readonly MarkPart[]): void => parts.forEach((node, i) => key(i, () => {
    if (!isBranch(node)) {
      if (node.type === "lineBreak") emit("br", {});
      else if (isCodeText(node)) emit("code", { ...part("codeSpan", { translate: "no", dir: "ltr" }), text: node.text });
      else emit("span", { text: node.text });
    } else if (node.mark.type === "link") emit("a", part("link", { href: node.mark.href, title: node.mark.title || node.mark.href, rel: "noopener noreferrer nofollow" }), () => Line(node.children));
    else emit(TAGS[node.mark.type as keyof typeof TAGS], {}, () => Line(node.children));
  }));
  const line = (nodes: readonly EditorInline[]): Content => () => {
    Line(markTree(nodes));
    // An empty line, or a new line at the end, has no height without this.
    if (nodes.at(-1)?.type !== "text") key("end", () => emit("br", {}));
  };
  const Item = (item: EditorItem): void => {
    if (item.isChecked === undefined) return emit("li", part("item"), () => Blocks(item.children));
    emit("li", part("task", { "data-k-task": "" }), () => {
      emit("span", {}, () => emit("input", { ...part("checkbox", { type: "checkbox", tabindex: "-1", disabled: "" }), checked: item.isChecked }));
      emit("div", part("item"), () => Blocks(item.children));
    });
  };
  const Block = (block: EditorBlock): void => {
    switch (block.type) {
      case "paragraph": return emit("p", part("paragraph", { dir: "auto" }), line(block.children));
      case "heading": return emit(`h${block.level}`, part(`heading${block.level}`, { dir: "auto" }), line(block.children));
      case "quote": return emit("blockquote", part("quote"), () => Blocks(block.children));
      case "list": return emit(block.kind === "number" ? "ol" : "ul", part(`list-${block.kind}`, { "data-kind": block.kind, ...(block.start && { start: String(block.start) }) }), () => block.items.forEach((item, i) => key(i, () => Item(item))));
      case "code": return emit("pre", part("code", { dir: "ltr" }), () => emit("code", { attrs: { translate: "no", "data-language": block.language }, text: block.text || "\n" }));
      case "divider": return emit("hr", part("divider"));
      case "picture": return emit("figure", part("picture", { "data-k-picture": "" }), () => emit("img", part("image", { src: block.src, alt: block.contentDescription, ...(block.width && block.height && { width: String(block.width), height: String(block.height) }) })));
      case "table": return emit("div", part("tableFrame", { "data-k-table": "" }), () => emit("table", part("table"), () => emit("tbody", {}, () => block.rows.forEach((cells, row) => key(row, () => emit("tr", {}, () => cells.forEach((cell, column) => key(column, () => {
        const align = block.align[column];
        emit(row ? "td" : "th", { ...part(row ? "cell" : "headCell"), ...(align && { style: { "text-align": align } }), text: cell.map((node) => (node.type === "text" ? node.text : " ")).join("") });
      }))))))));
    }
  };
  const Blocks = (blocks: readonly EditorBlock[]): void => blocks.forEach((block, i) => key(i, () => Block(block)));
  Blocks(children.length ? children : [{ type: "paragraph", children: [] }]);
};
