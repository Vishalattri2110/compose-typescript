import { CannotDraw } from "../cannot-draw.ts";
import { nameOf, type CardElement } from "../element-tree.ts";
import type { Pixels } from "../picture/pixels.ts";
import type { Cascade, Style } from "../style/cascade.ts";
import { unquoted } from "../style/rules.ts";
import type { Box, InlineItem } from "./box.ts";

/** They have a look or a content that only a browser knows. */
const NOT_DRAWN = new Set(["input", "select", "textarea", "video", "audio", "iframe", "canvas", "table", "progress", "meter", "object", "embed", "details", "math", "sup", "sub", "ruby"]);
const NO_SIDES = { top: 0, right: 0, bottom: 0, left: 0 };

const newBox = (element: CardElement, style: Style, kind: Box["kind"], more: Partial<Box> = {}): Box => ({
  element, style, kind, children: [], absolutes: [], items: [], lines: [], picture: null, x: 0, y: 0, width: 0, height: 0, padding: NO_SIDES, border: NO_SIDES, isAnonymous: false, ...more,
});

type Part = { block: Box } | { inline: InlineItem };

export class BoxMaker {
  constructor(private readonly cascade: Cascade, private readonly pictureOf: (address: string, element: CardElement) => Pixels) {}

  rootBox(page: CardElement): Box {
    const html = this.cascade.styleOf(page, null);
    const [body] = page.children;
    return this.boxOf(body, this.cascade.styleOf(body, html));
  }

  /** What stands before and after the content, from ::before and ::after. */
  private pseudo(element: CardElement, style: Style, name: "before" | "after"): Part[] {
    const own = this.cascade.styleOf(element, style, name);
    const content = own.get("content");
    if (content === "none" || content === "normal" || own.get("display") === "none") return [];
    if (!/^(["']).*\1$/s.test(content)) throw new CannotDraw(`content: ${content} cannot be drawn (on ${nameOf(element)}).`);
    const part: CardElement = { tag: `::${name}`, classes: new Set(), attributes: new Map(), inline: {}, text: unquoted(content), language: element.language, parent: element, children: [] };
    return this.partsWith(part, own, () => this.textParts(part, own));
  }

  private textParts(element: CardElement, style: Style): Part[] {
    return element.text ? [{ inline: { kind: "text", text: element.text, style, element } }] : [];
  }
  private contentOf(element: CardElement, style: Style): Part[] {
    const inside = element.children.length ? element.children.flatMap((child) => this.partsOf(child, style)) : this.textParts(element, style);
    return [...this.pseudo(element, style, "before"), ...inside, ...this.pseudo(element, style, "after")];
  }
  private partsOf(element: CardElement, around: Style): Part[] {
    if (element.tag === "br") return [{ inline: { kind: "break" } }];
    if (element.tag === "wbr") return [];
    const style = this.cascade.styleOf(element, around);
    if (style.get("display") === "none") return [];
    if (NOT_DRAWN.has(element.tag)) throw new CannotDraw(`<${element.tag}> cannot be drawn.`);
    return this.partsWith(element, style, () => this.contentOf(element, style));
  }

  private partsWith(element: CardElement, style: Style, content: () => Part[]): Part[] {
    const display = style.get("display");
    if (display === "contents") return content();
    const isOut = ["absolute", "fixed"].includes(style.get("position"));
    const isReplaced = element.tag === "img" || element.tag === "svg";
    if (display === "inline" && !isOut && !isReplaced) {
      const box = { element, style };
      const parts = content();
      if (parts.some((part) => "block" in part)) throw new CannotDraw(`a block inside of an inline element cannot be drawn (on ${nameOf(element)}). Use a Box or a Column around it.`);
      return [{ inline: { kind: "open", box } }, ...parts, { inline: { kind: "close", box } }];
    }
    if (style.get("float") !== "none") throw new CannotDraw(`float cannot be drawn (on ${nameOf(element)}).`);
    const box = this.boxWith(element, style, isReplaced ? () => [] : content);
    if (!isOut && /^inline/.test(display)) return [{ inline: { kind: "atom", box } }];
    return [{ block: box }];
  }

  private boxOf(element: CardElement, style: Style): Box {
    return this.boxWith(element, style, () => this.contentOf(element, style));
  }
  private boxWith(element: CardElement, style: Style, content: () => Part[]): Box {
    if (element.tag === "img") {
      const address = element.attributes.get("src");
      if (!address) throw new CannotDraw("a picture has no address.");
      return newBox(element, style, "picture", { picture: this.pictureOf(address, element) });
    }
    if (element.tag === "svg") return newBox(element, style, "drawing");
    const display = style.get("display").replace(/^inline-/, "");
    const kind = display === "flex" ? "flex" : display === "grid" ? "grid" : "block";
    if (!["flex", "grid", "block", "inline", "-webkit-box", "flow-root", "list-item"].includes(display)) throw new CannotDraw(`display: ${style.get("display")} cannot be drawn (on ${nameOf(element)}).`);
    const parts = content();
    const box = newBox(element, style, kind);
    const isOut = ({ style }: Box) => ["absolute", "fixed"].includes(style.get("position"));
    const inFlow: Part[] = [];
    for (const part of parts) {
      if ("block" in part && isOut(part.block)) box.absolutes.push(part.block);
      else inFlow.push(part);
    }
    if (kind === "block" && !inFlow.some((part) => "block" in part)) {
      box.kind = "inline";
      box.items = inFlow.flatMap((part) => ("inline" in part ? part.inline : []));
      return box;
    }
    // Text next to blocks gets a block of its own. Inside of a Row or a Box, everything on its own is one.
    let text: InlineItem[] = [];
    let depth = 0;
    const flush = () => {
      if (text.some((item) => item.kind !== "text" || item.text.trim())) box.children.push(this.around(element, style, text));
      text = [];
    };
    for (const part of inFlow) {
      if ("block" in part) {
        flush();
        box.children.push(part.block);
        continue;
      }
      const item = part.inline;
      if (kind === "block") {
        text.push(item);
        continue;
      }
      if (item.kind === "atom" && !depth) {
        flush();
        box.children.push(item.box);
        continue;
      }
      if (item.kind === "open" && !depth++) flush();
      text.push(item);
      if (item.kind === "close" && !--depth) {
        box.children.push(this.asBlock(text));
        text = [];
      }
    }
    flush();
    return box;
  }
  /** An inline element that became a child of a Row or a Box is a block with its own style. */
  private asBlock(items: InlineItem[]): Box {
    const [first] = items;
    if (first.kind !== "open") throw new Error("not an element");
    return newBox(first.box.element, first.box.style, "inline", { items: items.slice(1, -1) });
  }
  private around(element: CardElement, style: Style, items: InlineItem[]): Box {
    const plain = this.cascade.anonymous(style);
    return newBox(element, plain, "inline", { items, isAnonymous: true });
  }
}
