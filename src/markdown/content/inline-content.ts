import { emit, key, type Content } from "../../runtime/composer.ts";
import { Element } from "../../foundation/element.ts";
import { Link } from "../../router/link.ts";
import { Modifier, type ModifierChain } from "../../style/modifier.ts";
import type { TagName } from "../../html/attributes.ts";
import type { MarkdownImage, MarkdownInline, MarkdownLink } from "../nodes.ts";
import { modifierOf, type MarkdownLook } from "./markdown-look.ts";
import { IMAGE_SCHEMES, isAllowedAddress } from "./safe-addresses.ts";

/** One element with text and marks in it. Plain text needs no elements of its own. */
export const emitInlines = (tag: TagName, modifier: ModifierChain, nodes: readonly MarkdownInline[], look: MarkdownLook, attrs: Record<string, string | null> = {}): void => {
  const props = modifier.toProps();
  const [first] = nodes;
  const withAttrs = { ...props, attrs: { ...props.attrs, ...attrs } };
  if (nodes.length === 1 && first.type === "text") emit(tag, { ...withAttrs, text: first.text });
  else emit(tag, withAttrs, () => InlineContent(nodes, look));
};

export const InlineContent = (nodes: readonly MarkdownInline[], look: MarkdownLook): void => {
  nodes.forEach((node, i) => key(i, () => InlineNode(node, look)));
};

const TAGS = { emphasis: "em", strong: "strong", strike: "del", underline: "u" } as const;
const InlineNode = (node: MarkdownInline, look: MarkdownLook): void => {
  const { components } = look;
  switch (node.type) {
    case "text": return emit("span", { text: node.text });
    case "lineBreak": return emit("br", {});
    case "emphasis": case "strong": case "strike": case "underline": {
      const own = components[node.type];
      return own ? own(node, () => InlineContent(node.children, look)) : emitInlines(TAGS[node.type], Modifier, node.children, look);
    }
    case "codeSpan":
      if (components.codeSpan) return components.codeSpan(node);
      // Code is written from left to right in every language. Without this, "code()" ends with its name in Arabic.
      return Element("code", { modifier: Modifier.attrs({ translate: "no", dir: "ltr" }).then(modifierOf(look, "codeSpan", node)), text: node.text });
    case "inlineHtml":
      if (components.inlineHtml) return components.inlineHtml(node);
      return Element("span", { modifier: modifierOf(look, "inlineHtml", node), text: node.text });
    case "link": return MarkdownLinkContent(node, look);
    case "image": return MarkdownImageContent(node, look);
  }
};

const MarkdownLinkContent = (node: MarkdownLink, look: MarkdownLook): void => {
  const content: Content = () => InlineContent(node.children, look);
  // One bad address takes only its own link away.
  if (!isAllowedAddress(node.href, look.schemes)) return content();
  if (look.components.link) return look.components.link(node, content);
  Link({ href: node.href, modifier: Modifier.attrs({ title: node.title }).then(modifierOf(look, "link", node)) }, content);
};
const MarkdownImageContent = (node: MarkdownImage, look: MarkdownLook): void => {
  if (!isAllowedAddress(node.src, IMAGE_SCHEMES)) return emit("span", { text: node.alt });
  if (look.components.image) return look.components.image(node);
  Element("img", {
    modifier: Modifier.css({ "max-width": "100%", height: "auto" }).then(modifierOf(look, "image", node)),
    attrs: { src: node.src, alt: node.alt, title: node.title, width: node.width, height: node.height, loading: "lazy", decoding: "async" },
  });
};
