import type { MarkdownBlock, MarkdownInline, MarkdownItem } from "../nodes.ts";
import type { OpenBlock } from "./block-parser.ts";
import { trimEnd } from "./characters.ts";
import type { HeadingIds } from "./heading-ids.ts";
import { parseInlines, type InlineContext } from "./inline-parser.ts";
import { textOf } from "../text-of.ts";
import { withoutUnfinishedTable } from "./unfinished.ts";

const CHECKBOX = /^\[([ xX])\][ \t\n]+(?=\S)/;

/** How many elements are made of a node decides how long it takes to show it. All others count for one. */
const COUNTS: Partial<Record<OpenBlock["type"], number>> = { code: 20, table: 10, list: 3, divider: 3, definitions: 0 };
const TASK = 10;
/** Each column has a look of its own, for all of its cells. */
const COLUMN = 10;
const countOf = (nodes: readonly MarkdownInline[]): number => nodes.reduce((sum, node) => sum + 1 + ("children" in node ? countOf(node.children) : 0), 0);

/** How many nodes there may still be, for the whole text. */
export interface Room {
  nodes: number;
}

/** Turns finished blocks into plain nodes, and reads the marks in their texts. `isLast` is for the end of a text that is still growing. */
export class NodeMaker {
  /** The line where there was no more room. Nothing is made of it and of what follows. */
  stoppedAt: number | undefined;
  constructor(private readonly context: InlineContext, private readonly ids: HeadingIds, private readonly room: Room) {}

  blocks(blocks: OpenBlock[], isLast: boolean): MarkdownBlock[] {
    return blocks.flatMap((block, i) => this.block(block, isLast && i === blocks.length - 1) ?? []);
  }
  /** Null for what shows nothing, such as definitions, and when there is no room. */
  private block(block: OpenBlock, isLast: boolean): MarkdownBlock | null {
    if (!this.take(COUNTS[block.type] ?? 1, block.firstLine)) return null;
    const after = block.lastLine + 1;
    switch (block.type) {
      case "paragraph": return this.paragraph(block.lines.join("\n"), after, isLast);
      case "heading": {
        const children = this.inlines(block.lines[0], after, isLast);
        return { type: "heading", level: block.level as 1, id: this.ids.next(textOf(children)), children };
      }
      case "quote": {
        const children = this.blocks(block.children, isLast);
        return this.isCutOff(children, block) ? null : { type: "quote", children };
      }
      case "list": return this.list(block, isLast);
      case "code": {
        const [, language, meta] = /^(\S*)\s*([^]*)$/.exec(block.info ?? "")!;
        return { type: "code", text: block.lines.join("\n"), ...(language && { language }), ...(meta && { meta }) };
      }
      case "html": return { type: "html", text: block.lines.join("\n") };
      case "divider": return { type: "divider" };
      case "table": return this.table(block, isLast);
      default: return null;
    }
  }

  /** false from the first time that something does not fit, so nothing later gets in front of it. */
  private take(count: number, line: number): boolean {
    if (this.stoppedAt !== undefined) return false;
    if (count > this.room.nodes) this.stoppedAt = line;
    else this.room.nodes -= count;
    return this.stoppedAt === undefined;
  }
  /** Something was in it, but nothing of that had room. */
  private isCutOff(made: readonly unknown[], { children }: OpenBlock): boolean {
    return this.stoppedAt !== undefined && !made.length && children.length > 0;
  }

  /** A text whose marks have no room is shown as it was written, and is the last one. */
  private inlines(text: string, nextLine: number, isLast: boolean): MarkdownInline[] {
    const children = parseInlines(text, this.context, isLast);
    const count = countOf(children);
    if (count <= this.room.nodes) {
      this.room.nodes -= count;
      return children;
    }
    this.room.nodes = 0;
    this.stoppedAt ??= nextLine;
    return [{ type: "text", text: trimEnd(text) }];
  }
  private paragraph(text: string, nextLine: number, isLast: boolean): MarkdownBlock | null {
    const shown = isLast ? withoutUnfinishedTable(text) : text;
    return trimEnd(shown) || !isLast ? { type: "paragraph", children: this.inlines(shown, nextLine, isLast) } : null;
  }

  private list(list: OpenBlock, isLast: boolean): MarkdownBlock | null {
    const { number } = list.marker!;
    const items = list.children.flatMap((item, i) => this.item(item, isLast && i === list.children.length - 1) ?? []);
    if (!items.length) return null;
    return { type: "list", isOrdered: number !== null, ...(number !== null && number !== 1 && { start: number }), isLoose: list.isLoose, items };
  }
  private item(item: OpenBlock, isLast: boolean): MarkdownItem | null {
    const [first] = item.children;
    const checkbox = first?.type === "paragraph" ? CHECKBOX.exec(first.lines.slice(0, 2).join("\n")) : null;
    if (!this.take(checkbox ? TASK : 1, item.firstLine)) return null;
    if (checkbox) first.lines = first.lines.join("\n").slice(checkbox[0].length).split("\n");
    const children = this.blocks(item.children, isLast);
    return this.isCutOff(children, item) ? null : { type: "item", ...(checkbox && { isChecked: checkbox[1] !== " " }), children };
  }

  private table({ rows, align, firstLine }: OpenBlock, isLast: boolean): MarkdownBlock | null {
    const made: MarkdownInline[][][] = [];
    // The line below the head is no row.
    const lineOf = (row: number) => firstLine + (row ? row + 1 : 0);
    for (const [i, row] of rows.entries()) {
      if (!this.take(row.length * (i ? 1 : COLUMN), lineOf(i))) break;
      made.push(row.map((cell) => this.inlines(cell, lineOf(i + 1), isLast && i === rows.length - 1)));
    }
    const [head, ...others] = made;
    return head ? { type: "table", align, head, rows: others } : null;
  }
}
