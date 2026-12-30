import { commonEntities } from "../entities/common-entities.ts";
import type { MarkdownBlock, MarkdownDocument, MarkdownLimit, MarkdownOptions } from "../nodes.ts";
import { BlockParser, type OpenBlock } from "./block-parser.ts";
import { HeadingIds } from "./heading-ids.ts";
import type { InlineContext } from "./inline-parser.ts";
import type { Definition } from "./link-parts.ts";
import { NodeMaker, type Room } from "./node-maker.ts";
import { withoutUnfinishedLine } from "./unfinished.ts";

const DEFAULTS = { maxLength: 200_000, maxDepth: 100, maxCells: 50_000, maxReferenceLength: 200_000, maxNodes: 50_000 };
/** The last two blocks are read again: a line that is not finished may still join the block before it, as "2" does that becomes "2.". */
const READ_AGAIN = 2;

/** What the blocks so far have used, for those that follow. */
class Used {
  cells = 0;
  referenceLength = 0;
  limited = new Set<MarkdownLimit>();
  /** From here on, the text is plain because there was no more room for nodes. */
  plainFrom: number | undefined;
  constructor(readonly ids: HeadingIds, readonly room: Room) {}
  copy(): Used {
    const copy = new Used(this.ids.copy(), { ...this.room });
    [copy.cells, copy.referenceLength, copy.limited, copy.plainFrom] = [this.cells, this.referenceLength, new Set(this.limited), this.plainFrom];
    return copy;
  }
}
/** The node of the last time wherever nothing changed, so in a long list only the item that grows is drawn again. */
const reuse = <T>(before: unknown, now: T): T => {
  if (Object.is(before, now) || typeof before !== "object" || typeof now !== "object" || !before || !now || Array.isArray(before) !== Array.isArray(now)) return now;
  const names = Object.keys(now) as (keyof T)[];
  let isSame = names.length === Object.keys(before).length;
  for (const name of names) {
    const old = (before as T)[name];
    now[name] = reuse(old, now[name]);
    isSame &&= Object.is(old, now[name]);
  }
  return isSame ? (before as T) : now;
};

/** Something that happened while lines became blocks, and in which line. */
interface Noted {
  line: number;
  cells?: number;
  limited?: MarkdownLimit;
  label?: string;
  definition?: Definition;
}
type LookedUp = Map<string, Definition | undefined>;

const isSame = (a: Definition | undefined, b: Definition | undefined): boolean => a?.href === b?.href && a?.title === b?.title;

/** Reads a text once, or again and again while it grows. Finished blocks stay the same objects then, and only what follows them is read. */
export class DocumentReader {
  private readonly options: typeof DEFAULTS & Pick<Required<MarkdownOptions>, "entities" | "linksAddresses">;
  private readonly prefix: string;
  /** The text of the last time. Up to `cut` it is read for good, and `done` is what became of it. */
  private text = "";
  private cut = 0;
  private done: MarkdownBlock[] = [];
  private used: Used;
  private definitions = new Map<string, Definition>();
  /** What the labels in `done` stood for. A definition that comes later can change that. */
  private lookedUp: LookedUp = new Map();
  /** What was shown the last time, also of the blocks that are read again. */
  private shown: MarkdownBlock[] = [];

  constructor({ entities = commonEntities, linksAddresses = true, idPrefix = "", ...limits }: MarkdownOptions = {}) {
    this.options = { ...DEFAULTS, ...Object.fromEntries(Object.entries(limits).filter(([, value]) => value !== undefined)), entities, linksAddresses };
    this.prefix = idPrefix;
    this.used = this.nothingUsed();
  }
  private nothingUsed(): Used {
    return new Used(new HeadingIds(this.prefix), { nodes: this.options.maxNodes });
  }

  /** `isGrowing`: more will follow, so what may be the beginning of a mark waits. */
  read(whole: string, isGrowing = false): MarkdownDocument {
    const isCut = whole.length > this.options.maxLength;
    const text = isCut ? whole.slice(0, this.options.maxLength) : whole;
    if (!text.startsWith(this.text)) this.forget();
    this.text = text;
    let document = this.readRest(isGrowing && !isCut);
    if (!document) {
      this.forget();
      document = this.readRest(isGrowing && !isCut)!;
    }
    return isCut ? { ...document, limited: ["length", ...(document.limited ?? [])] } : document;
  }
  private forget(): void {
    this.cut = 0;
    this.done = [];
    this.used = this.nothingUsed();
    this.definitions = new Map();
    this.lookedUp = new Map();
  }

  /** Null when a definition in the rest changes what was read already. */
  private readRest(isGrowing: boolean): MarkdownDocument | null {
    const rest = this.text.slice(this.cut);
    const { blocks, noted, starts } = this.readBlocks(isGrowing ? withoutUnfinishedLine(rest) : rest);

    // Definitions count for the whole text, also above them, and the first one with a label wins.
    const definitions = new Map(this.definitions);
    for (const { label, definition } of noted) if (label !== undefined && !definitions.has(label)) definitions.set(label, definition!);
    for (const [label, before] of this.lookedUp) if (!isSame(before, definitions.get(label))) return null;

    const kept = Math.max(0, blocks.length - READ_AGAIN);
    const cutLine = kept ? blocks[kept].firstLine : 0;
    this.count(this.used, noted.filter(({ line }) => line < cutLine));
    for (const { line, label } of noted) if (label !== undefined && line < cutLine) this.definitions.set(label, definitions.get(label)!);
    const linesFrom = this.cut;
    for (const block of this.makeNodes(blocks.slice(0, kept), false, this.used, definitions, this.lookedUp, starts, linesFrom)) this.done.push(block);
    if (kept) this.cut += starts[cutLine];

    const used = this.used.copy();
    this.count(used, noted.filter(({ line }) => line >= cutLine));
    const last = this.makeNodes(blocks.slice(kept), isGrowing, used, definitions, new Map(), starts, linesFrom);
    const plain = used.plainFrom === undefined ? "" : this.text.slice(used.plainFrom).trim();
    if (plain) last.push({ type: "paragraph", children: [{ type: "text", text: plain }] });
    const { length } = this.done;
    this.shown = [...this.done, ...last.map((block, i) => reuse(this.shown[length + i], block))];
    return { type: "document", children: this.shown, ...(used.limited.size && { limited: [...used.limited] }) };
  }

  /** `linesFrom` is where the first line of `starts` is in the whole text. */
  private makeNodes(blocks: OpenBlock[], isLast: boolean, used: Used, definitions: Map<string, Definition>, lookedUp: LookedUp, starts: number[], linesFrom: number): MarkdownBlock[] {
    if (used.plainFrom !== undefined) return [];
    const maker = this.makerFor(used, definitions, lookedUp);
    const nodes = maker.blocks(blocks, isLast);
    if (maker.stoppedAt !== undefined) {
      used.plainFrom = linesFrom + (starts[maker.stoppedAt] ?? Infinity);
      used.limited.add("nodes");
    }
    return nodes;
  }

  private readBlocks(text: string): { blocks: OpenBlock[]; noted: Noted[]; starts: number[] } {
    const { entities, maxDepth, maxCells } = this.options;
    const noted: Noted[] = [];
    const starts: number[] = [];
    let { cells } = this.used;
    const parser = new BlockParser({
      entities, maxDepth,
      define: (label, definition, block) => noted.push({ line: block.firstLine, label, definition }),
      onTooDeep: () => noted.push({ line: starts.length - 1, limited: "depth" }),
      takeCells: (count, { firstLine }) => {
        const isFull = cells + count > maxCells;
        if (!isFull) cells += count;
        noted.push(isFull ? { line: firstLine, limited: "cells" } : { line: firstLine, cells: count });
        return !isFull;
      },
    });
    const ending = /\r\n?|\n/g;
    for (let start = 0; start < text.length; start = ending.lastIndex) {
      const match = ending.exec(text);
      starts.push(start);
      parser.add(text.slice(start, match?.index));
      if (!match) break;
    }
    parser.end();
    return { blocks: parser.root.children, noted, starts };
  }
  private count(used: Used, noted: Noted[]): void {
    for (const { cells, limited } of noted) {
      if (cells) used.cells += cells;
      if (limited) used.limited.add(limited);
    }
  }
  private makerFor(used: Used, definitions: Map<string, Definition>, lookedUp: LookedUp): NodeMaker {
    const { entities, linksAddresses, maxDepth, maxReferenceLength } = this.options;
    const context: InlineContext = {
      entities, linksAddresses, maxDepth,
      onTooDeep: () => void used.limited.add("depth"),
      define: (label) => {
        const definition = definitions.get(label);
        lookedUp.set(label, definition);
        if (!definition) return undefined;
        const length = definition.href.length + (definition.title?.length ?? 0);
        if (used.referenceLength + length > maxReferenceLength) return void used.limited.add("references");
        used.referenceLength += length;
        return definition;
      },
    };
    return new NodeMaker(context, used.ids, used.room);
  }
}
