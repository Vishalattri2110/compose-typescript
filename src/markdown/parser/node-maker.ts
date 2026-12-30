import type { MarkdownBlock, MarkdownInline, MarkdownItem } from "../nodes.ts";
import type { OpenBlock } from "./block-parser.ts";
import { trimEnd } from "./characters.ts";
import type { HeadingIds } from "./heading-ids.ts";
import { parseInlines, type InlineContext } from "./inline-parser.ts";
import { textOf } from "../text-of.ts";
import { withoutUnfinishedTable } from "./unfinished.ts";

const CHECKBOX = /^\[([ xX])\][ \t\n]+(?=\S)/;

/** Turns finished blocks into plain nodes, and reads the marks in their texts. `isLast` is for the end of a text that is still growing. */
export class NodeMaker {
  constructor(private readonly context: InlineContext, private readonly ids: HeadingIds) {}

  /** Null for what shows nothing, such as definitions. */
  block(block: OpenBlock, isLast: boolean): MarkdownBlock | null {
    switch (block.type) {
      case "paragraph": return this.paragraph(block.lines.join("\n"), isLast);
      case "heading": {
        const children = this.inlines(block.lines[0], isLast);
        return { type: "heading", level: block.level as 1, id: this.ids.next(textOf(children)), children };
      }
      case "quote": return { type: "quote", children: this.blocks(block.children, isLast) };
      case "list": {
        const { number } = block.marker!;
        const items = block.children.map((item, i) => this.item(item, isLast && i === block.children.length - 1));
        return { type: "list", isOrdered: number !== null, ...(number !== null && number !== 1 && { start: number }), isLoose: block.isLoose, items };
      }
      case "code": {
        const [, language, meta] = /^(\S*)\s*([^]*)$/.exec(block.info ?? "")!;
        return { type: "code", text: block.lines.join("\n"), ...(language && { language }), ...(meta && { meta }) };
      }
      case "html": return { type: "html", text: block.lines.join("\n") };
      case "divider": return { type: "divider" };
      case "table": {
        const [head, ...rows] = block.rows.map((row, i) => row.map((cell) => this.inlines(cell, isLast && i === block.rows.length - 1)));
        return { type: "table", align: block.align, head, rows };
      }
      default: return null;
    }
  }
  blocks(blocks: OpenBlock[], isLast: boolean): MarkdownBlock[] {
    return blocks.flatMap((block, i) => this.block(block, isLast && i === blocks.length - 1) ?? []);
  }

  private inlines(text: string, isLast: boolean): MarkdownInline[] {
    return parseInlines(text, this.context, isLast);
  }
  private paragraph(text: string, isLast: boolean): MarkdownBlock | null {
    const shown = isLast ? withoutUnfinishedTable(text) : text;
    return trimEnd(shown) || !isLast ? { type: "paragraph", children: this.inlines(shown, isLast) } : null;
  }
  private item(item: OpenBlock, isLast: boolean): MarkdownItem {
    const [first] = item.children;
    const checkbox = first?.type === "paragraph" ? CHECKBOX.exec(first.lines.slice(0, 2).join("\n")) : null;
    if (checkbox) first.lines = first.lines.join("\n").slice(checkbox[0].length).split("\n");
    return { type: "item", ...(checkbox && { isChecked: checkbox[1] !== " " }), children: this.blocks(item.children, isLast) };
  }
}
