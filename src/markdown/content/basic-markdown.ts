import { CompositionLocalProvider } from "../../runtime/composition-local.ts";
import { Element, type WithModifier } from "../../foundation/element.ts";
import type { MarkdownDocument } from "../nodes.ts";
import { BlockContent } from "./block-content.ts";
import { LocalMarkdownLook, rememberSame } from "./markdown-look.ts";
import type { MarkdownComponents, MarkdownModifiers } from "./markdown-parts.ts";
import { MARKDOWN_SCHEMES } from "./safe-addresses.ts";

/** What `Markdown` of every design system has too. */
export interface MarkdownContentProps extends WithModifier {
  /** Composables that take the place of an element, such as `link`, `image`, `code`, and `heading`. */
  components?: MarkdownComponents;
  /**
   * Draws code with colors, as elements whose text is the same. There is no highlighter in the package: they are large, and an app that shows no code
   * should not download one.
   */
  highlight?: (code: string, language: string | undefined) => void;
  /** What an address may begin with. The text of any other link is shown without a link. Default: `MARKDOWN_SCHEMES`, which are http, https, mailto, and tel */
  schemes?: readonly string[];
  /** What "#" is. A page has a title of its own mostly, and then 2 makes "#" an `<h2>` and "##" an `<h3>`. Default: 1 */
  headingLevel?: 1 | 2 | 3 | 4 | 5 | 6;
}
export interface BasicMarkdownProps extends MarkdownContentProps {
  /** The look of the elements that are not replaced. */
  modifiers?: MarkdownModifiers;
}

/**
 * Shows a text that parseMarkdown() or rememberMarkdown() has read, as real elements and without a look. It takes what was read and not the text, so a
 * page whose text is read in load() brings no parser to the browser:
 *
 *   BasicMarkdown(data.article, { modifiers: { heading: ({ level }) => Modifier.css({ "font-size": level === 1 ? "2rem" : "1.5rem" }) } });
 */
export const BasicMarkdown = (document: MarkdownDocument, props: BasicMarkdownProps = {}): void => {
  const look = rememberSame({
    components: rememberSame(props.components ?? {}), modifiers: rememberSame(props.modifiers ?? {}), highlight: props.highlight,
    schemes: props.schemes ?? MARKDOWN_SCHEMES, headingLevel: props.headingLevel ?? 1,
  });
  Element("div", { modifier: props.modifier }, () => CompositionLocalProvider([LocalMarkdownLook.provides(look)], () => BlockContent(document.children)));
};
