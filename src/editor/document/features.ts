import { joinTexts, linesOf, textWith } from "./marks.ts";
import { documentOf } from "./document-of.ts";
import type { EditorBlock, EditorDocument, EditorHeadingLevel, EditorInline, EditorListKind, EditorMark, EditorMarkName } from "./nodes.ts";
import { markChecked } from "./read-document.ts";

/**
 * What people can use. Everything that is not named is on. What is off has no button and no shortcut, and is not taken from what they paste either: a
 * heading becomes a paragraph then, and a picture a link.
 *
 *   features: { heading: [2, 3], picture: false }
 *
 * Nobody can write in a `table` yet. One that is in a text already is shown and kept, unless this is off. Then it becomes lines, as a pasted one does.
 */
export interface EditorFeatures extends Partial<Record<EditorMarkName | "link" | "quote" | "bulletList" | "numberedList" | "taskList" | "codeBlock" | "divider" | "picture" | "table", boolean>> {
  /** All six levels, none, or those that the page has room for. */
  heading?: boolean | readonly EditorHeadingLevel[];
}
export type EditorFeature = keyof EditorFeatures;

const ALL_LEVELS: readonly EditorHeadingLevel[] = [1, 2, 3, 4, 5, 6];
const LISTS = { bullet: "bulletList", number: "numberedList", task: "taskList" } as const;

export const has = (features: EditorFeatures, name: Exclude<EditorFeature, "heading">): boolean => features[name] !== false;
export const levelsOf = ({ heading = true }: EditorFeatures): readonly EditorHeadingLevel[] => (heading === true ? ALL_LEVELS : heading || []);
export const hasList = (features: EditorFeatures, kind: EditorListKind): boolean => has(features, LISTS[kind]);

/** Turns whatever is switched off into something that is not. The words always stay. */
class FeatureFilter {
  private readonly levels: readonly EditorHeadingLevel[];
  constructor(private readonly features: EditorFeatures) { this.levels = levelsOf(features); }

  line(nodes: readonly EditorInline[]): EditorInline[] {
    const isOn = ({ type }: EditorMark) => has(this.features, type);
    if (!nodes.some((node) => node.type === "text" && node.marks?.some((mark) => !isOn(mark)))) return nodes as EditorInline[];
    return joinTexts(nodes.map((node) => (node.type === "text" ? textWith(node.text, (node.marks ?? []).filter(isOn)) : node)));
  }
  blocks(blocks: readonly EditorBlock[]): EditorBlock[] {
    const kept = blocks.flatMap((block) => this.block(block));
    return kept.length === blocks.length && kept.every((block, i) => block === blocks[i]) ? blocks as EditorBlock[] : kept;
  }
  private inside(blocks: readonly EditorBlock[]): EditorBlock[] {
    const kept = this.blocks(blocks);
    return kept.length ? kept : [{ type: "paragraph", children: [] }];
  }

  private block(block: EditorBlock): EditorBlock[] {
    const { features } = this;
    switch (block.type) {
      case "paragraph": {
        const children = this.line(block.children);
        return [children === block.children ? block : { ...block, children }];
      }
      case "heading": {
        const children = this.line(block.children);
        if (!this.levels.length) return [{ type: "paragraph", children }];
        const level = this.levels.includes(block.level) ? block.level : this.levels.reduce((best, next) => (Math.abs(next - block.level) < Math.abs(best - block.level) ? next : best));
        return [level === block.level && children === block.children ? block : { type: "heading", level, children }];
      }
      case "quote": {
        const children = this.inside(block.children);
        if (!has(features, "quote")) return children;
        return [children === block.children ? block : { type: "quote", children }];
      }
      case "list": {
        const items = block.items.map((item) => { const children = this.inside(item.children); return children === item.children ? item : { ...item, children }; });
        const kind = [block.kind, "bullet" as const, "number" as const].find((other) => hasList(features, other));
        if (!kind) return items.flatMap(({ children }) => children);
        if (kind === block.kind) return [items.every((item, i) => item === block.items[i]) ? block : { ...block, items }];
        return [{ type: "list", kind, items: items.map(({ children }) => ({ type: "item", children })) }];
      }
      case "code": return has(features, "codeBlock") ? [block] : [{ type: "paragraph", children: linesOf(block.text) }];
      case "divider": return has(features, "divider") ? [block] : [];
      case "picture": {
        if (has(features, "picture")) return [block];
        const words = block.contentDescription || block.src;
        return [{ type: "paragraph", children: [textWith(words, has(features, "link") ? [{ type: "link", href: block.src }] : [])] }];
      }
      case "table": {
        const rows = block.rows.map((cells) => cells.map((cell) => this.line(cell)));
        if (has(features, "table")) return [{ ...block, rows }];
        return rows.map((cells) => ({ type: "paragraph", children: joinTexts(cells.flatMap((cell, i) => (i ? [textWith(" | ", []), ...cell] : cell))) }));
      }
    }
  }
}
export const blocksWithFeatures = (blocks: readonly EditorBlock[], features: EditorFeatures): EditorBlock[] => new FeatureFilter(features).blocks(blocks);
/** The same document when nothing in it is switched off. */
export const withFeatures = (document: EditorDocument, features: EditorFeatures): EditorDocument => {
  const children = blocksWithFeatures(document.children, features);
  return children === document.children ? document : markChecked(documentOf(children));
};
