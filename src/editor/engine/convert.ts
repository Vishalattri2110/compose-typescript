import { Fragment, type Mark, type Node, type Schema } from "prosemirror-model";
import { sortMarks } from "../document/marks.ts";
import type { EditorBlock, EditorHeadingLevel, EditorInline, EditorItem, EditorListKind, EditorMark, EditorMarkName, EditorTable } from "../document/nodes.ts";

const markOf = (schema: Schema, mark: EditorMark): Mark => schema.marks[mark.type].create(mark.type === "link" ? { href: mark.href, title: mark.title ?? null } : null);
const inlinesTo = (schema: Schema, nodes: readonly EditorInline[]): Node[] =>
  nodes.map((node) => (node.type === "text" ? schema.text(node.text, node.marks?.map((mark) => markOf(schema, mark))) : schema.nodes.lineBreak.create()));

/** The engine keeps a node as long as nothing in it changes, so only what was typed in is converted again, and the rest stays the same object. */
const converted = new WeakMap<Node, EditorBlock | null>();

const nodeOf = (schema: Schema, block: EditorBlock): Node => {
  const node = createNode(schema, block);
  converted.set(node, block);
  return node;
};
const createNode = (schema: Schema, block: EditorBlock): Node => {
  const { nodes } = schema;
  switch (block.type) {
    case "paragraph": return nodes.paragraph.create(null, inlinesTo(schema, block.children));
    case "heading": return nodes.heading.create({ level: block.level }, inlinesTo(schema, block.children));
    case "quote": return nodes.quote.create(null, nodesOf(schema, block.children));
    case "list": return nodes.list.create({ kind: block.kind, start: block.start ?? 1 },
      block.items.map((item) => nodes.item.create({ isChecked: block.kind === "task" ? item.isChecked === true : null }, nodesOf(schema, item.children))));
    case "code": return nodes.codeBlock.create({ language: block.language ?? null }, block.text ? schema.text(block.text) : null);
    case "divider": return nodes.divider.create();
    case "picture": return nodes.picture.create({ src: block.src, contentDescription: block.contentDescription, width: block.width ?? null, height: block.height ?? null });
    case "table": return nodes.table.create({ table: block });
  }
};
/** Blocks for the engine. They have to be checked, and without anything that is switched off. */
export const nodesOf = (schema: Schema, blocks: readonly EditorBlock[]): Node[] => {
  const nodes = blocks.map((block) => nodeOf(schema, block));
  return nodes.length ? nodes : [schema.nodes.paragraph.create()];
};
export const docOf = (schema: Schema, blocks: readonly EditorBlock[]): Node => schema.nodes.doc.create(null, nodesOf(schema, blocks));

const inlinesFrom = (parent: Node): EditorInline[] => parent.children.map((node): EditorInline => {
  if (!node.isText) return { type: "lineBreak" };
  if (!node.marks.length) return { type: "text", text: node.text! };
  return { type: "text", text: node.text!, marks: sortMarks(node.marks.map(({ type, attrs }): EditorMark => (type.name === "link" ? { type: "link", href: attrs.href, ...(attrs.title && { title: attrs.title }) } : { type: type.name as EditorMarkName }))) };
});
const itemFrom = (node: Node): EditorItem => ({ type: "item", ...(node.attrs.isChecked !== null && { isChecked: node.attrs.isChecked === true }), children: blocksFrom(node.content) });
const blockFrom = (node: Node): EditorBlock | null => {
  const { attrs } = node;
  switch (node.type.name) {
    case "paragraph": return { type: "paragraph", children: inlinesFrom(node) };
    case "heading": return { type: "heading", level: attrs.level as EditorHeadingLevel, children: inlinesFrom(node) };
    case "quote": return { type: "quote", children: blocksFrom(node.content) };
    case "list": return { type: "list", kind: attrs.kind as EditorListKind, ...(attrs.kind === "number" && attrs.start !== 1 && { start: attrs.start }), items: node.children.map(itemFrom) };
    case "codeBlock": return { type: "code", text: node.textContent, ...(attrs.language && { language: attrs.language }) };
    case "divider": return { type: "divider" };
    // Without an address it is still on its way.
    case "picture": return attrs.src ? { type: "picture", src: attrs.src, contentDescription: attrs.contentDescription, ...(attrs.width && attrs.height && { width: attrs.width, height: attrs.height }) } : null;
    case "table": return attrs.table as EditorTable;
    default: return null;
  }
};
export const blocksFrom = (content: Fragment): EditorBlock[] => {
  const blocks: EditorBlock[] = [];
  content.forEach((node) => {
    let block = converted.get(node);
    if (block === undefined) converted.set(node, block = blockFrom(node));
    if (block) blocks.push(block);
  });
  return blocks;
};
