import { key, type Content } from "../../runtime/composer.ts";
import { BasicCheckbox } from "../../basic/choice/checkbox.ts";
import { Element } from "../../foundation/element.ts";
import { Modifier } from "../../style/modifier.ts";
import type { MarkdownBlock, MarkdownCode, MarkdownHeading, MarkdownItem, MarkdownList, MarkdownTable } from "../nodes.ts";
import { textOf } from "../text-of.ts";
import { emitInlines, InlineContent } from "./inline-content.ts";
import { modifierOf, type MarkdownLook } from "./markdown-look.ts";
import { directionOf } from "./text-direction.ts";

const AUTO = { dir: "auto" };
const nothing = (): void => {};

export const BlockContent = (blocks: readonly MarkdownBlock[], look: MarkdownLook): void => {
  blocks.forEach((block, i) => key(i, () => BlockNode(block, look)));
};

const BlockNode = (node: MarkdownBlock, look: MarkdownLook): void => {
  const { components } = look;
  switch (node.type) {
    case "paragraph":
      if (components.paragraph) return components.paragraph(node, () => InlineContent(node.children, look));
      return emitInlines("p", modifierOf(look, "paragraph", node), node.children, look, AUTO);
    case "heading": return HeadingNode(node, look);
    case "quote":
      if (components.quote) return components.quote(node, () => BlockContent(node.children, look));
      return Element("blockquote", { modifier: modifierOf(look, "quote", node), attrs: { dir: directionOf(node.children) } }, () => BlockContent(node.children, look));
    case "list": return ListNode(node, look);
    case "code": return CodeNode(node, look);
    case "table": return TableNode(node, look);
    case "divider":
      if (components.divider) return components.divider(node);
      return Element("hr", { modifier: modifierOf(look, "divider", node) });
    case "html":
      if (components.html) return components.html(node);
      return Element("p", { modifier: Modifier.css({ "white-space": "pre-wrap", "overflow-wrap": "anywhere" }).then(modifierOf(look, "html", node)), text: node.text });
  }
};

const HeadingNode = (given: MarkdownHeading, look: MarkdownLook): void => {
  const level = Math.min(6, given.level + look.headingLevel - 1) as MarkdownHeading["level"];
  const node = level === given.level ? given : { ...given, level };
  if (look.components.heading) return look.components.heading(node, () => InlineContent(given.children, look));
  emitInlines(`h${level}`, modifierOf(look, "heading", node), node.children, look, { ...AUTO, id: node.id });
};

const ListNode = (node: MarkdownList, look: MarkdownLook): void => {
  const items: Content = () => node.items.forEach((item, i) => key(i, () => ItemNode(item, node.isLoose, look)));
  if (look.components.list) return look.components.list(node, items);
  const isTaskList = node.items.every(({ isChecked }) => isChecked !== undefined);
  // Dots and numbers say something, so they are there without a design system too. Without them, Safari no longer calls it a list.
  const markers = isTaskList ? Modifier.css({ "list-style-type": "none" }).attr("role", "list") : Modifier.css({ "list-style-type": node.isOrdered ? "decimal" : "disc", "padding-inline-start": "2em" });
  const modifier = markers.then(modifierOf(look, "list", node));
  const attrs = { dir: directionOf(node.items) };
  if (node.isOrdered) Element("ol", { modifier, attrs: { ...attrs, start: node.start } }, items);
  else Element("ul", { modifier, attrs }, items);
};

const ItemNode = (node: MarkdownItem, isLoose: boolean, look: MarkdownLook): void => {
  const content: Content = () => {
    if (node.isChecked === undefined) return ItemBlocks(node.children, isLoose, look);
    const [text, ...others] = node.children;
    TaskNode(node, text, look);
    ItemBlocks(others, isLoose, look);
  };
  if (look.components.item) return look.components.item(node, content);
  Element("li", { modifier: modifierOf(look, "item", node) }, content);
};
/** In a list without empty lines, a text is no paragraph of its own. */
const ItemBlocks = (blocks: readonly MarkdownBlock[], isLoose: boolean, look: MarkdownLook): void => {
  blocks.forEach((block, i) => key(i, () => {
    if (block.type === "paragraph" && !isLoose) InlineContent(block.children, look);
    else BlockNode(block, look);
  }));
};
/** The text is the name of the box, so a screen reader says both at once. */
const TaskNode = (node: MarkdownItem, text: MarkdownBlock, look: MarkdownLook): void => {
  Element("label", { modifier: modifierOf(look, "task", node) }, () => {
    if (look.components.checkbox) look.components.checkbox(node);
    else BasicCheckbox({ checked: node.isChecked!, onCheckedChange: nothing, enabled: false, modifier: modifierOf(look, "checkbox", node) });
    if (text.type === "paragraph") emitInlines("span", Modifier, text.children, look, AUTO);
  });
};

const CodeNode = (node: MarkdownCode, look: MarkdownLook): void => {
  if (look.components.code) return look.components.code(node);
  const { highlight } = look;
  const attrs = { translate: "no", "data-language": node.language } as const;
  // Safari does not let people reach what scrolls with the keyboard.
  Element("pre", { modifier: Modifier.css({ overflow: "auto" }).then(modifierOf(look, "code", node)), attrs: { tabindex: 0, dir: "ltr" } }, () => {
    if (highlight) Element("code", { attrs }, () => highlight(node.text, node.language));
    else Element("code", { attrs, text: node.text });
  });
};

const CSS_ALIGN = { start: "start", center: "center", end: "end" } as const;
/** What a table is about is not written anywhere, so the names of its columns are its name. */
export const tableNameOf = ({ head }: MarkdownTable): string => head.map(textOf).filter(Boolean).join(", ");
const TableNode = (node: MarkdownTable, look: MarkdownLook): void => {
  const { head, rows, align } = node;
  if (look.components.table) {
    return look.components.table(node, { head: (column) => InlineContent(head[column], look), cell: (row, column) => InlineContent(rows[row][column], look) });
  }
  const aligned = (column: number) => (align[column] ? Modifier.css({ "text-align": CSS_ALIGN[align[column]] }) : Modifier);
  const [headCell, cell] = [modifierOf(look, "headCell", node), modifierOf(look, "cell", node)];
  Element("div", { modifier: Modifier.css({ "overflow-x": "auto" }).then(modifierOf(look, "tableFrame", node)), attrs: { role: "region", tabindex: 0, "aria-label": tableNameOf(node) || null } }, () => {
    Element("table", { modifier: modifierOf(look, "table", node), attrs: { dir: directionOf([node]) } }, () => {
      Element("thead", {}, () => Element("tr", {}, () => head.forEach((name, column) => key(column, () => {
        // An empty one names nothing.
        if (name.length) emitInlines("th", aligned(column).then(headCell), name, look, { ...AUTO, scope: "col" });
        else Element("td", { modifier: headCell });
      }))));
      if (rows.length) Element("tbody", {}, () => rows.forEach((cells, row) => key(row, () => TableRowNode(cells, (column) => aligned(column).then(cell), look))));
    });
  });
};
const TableRowNode = (cells: MarkdownTable["head"], modifierAt: (column: number) => ReturnType<typeof modifierOf>, look: MarkdownLook): void => {
  Element("tr", {}, () => cells.forEach((cell, column) => key(column, () => emitInlines("td", modifierAt(column), cell, look, AUTO))));
};
