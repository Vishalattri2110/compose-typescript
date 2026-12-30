import { Modifier, remember, visuallyHidden, type ModifierChain } from "../../framework.ts";
import { directionOf, rememberSame, tableNameOf } from "../../building-blocks/index.ts";
import {
  BasicMarkdown, type MarkdownComponents, type MarkdownContentProps, type MarkdownDocument, type MarkdownHeading, type MarkdownModifiers,
} from "../../markdown/index.ts";
import { Checkbox } from "../choice/checkbox.ts";
import { Divider } from "../divider/divider.ts";
import { lookFor, lookModifier, type Look } from "../look/customize.ts";
import { Table } from "../table/table.ts";
import { TableContainer } from "../table/table-sections.ts";
import { Colors, Shape, spacing } from "../theme/theme.ts";
import { Link } from "../typography/link.ts";
import { variantModifier, type TypographyVariant } from "../typography/typography.ts";
import { CodeBlock } from "./code-block.ts";
import { belowOthers, flow, listSpacing, useFlowCss } from "./flow.ts";

/** `border` is the line next to a quote, and `code` what lies behind code in a text. */
export type MarkdownColors = "content" | "heading" | "link" | "quote" | "border" | "code";
export type MarkdownParts = "heading" | "paragraph" | "quote" | "list" | "item" | "checkbox" | "code" | "codeSpan" | "table" | "divider" | "html" | "link" | "image";
/** Tables, links, and checkboxes look like those of the theme. `parts` are on top of that. */
export interface MarkdownDefaults extends Look<MarkdownColors, MarkdownParts> {
  /** The text styles of the headings, from "#" to "######". Default: h4, h5, h6, subtitle1, subtitle2, subtitle2 */
  headingVariants?: readonly TypographyVariant[];
}
declare module "../look/customize.ts" {
  interface MaterialComponents { markdown: MarkdownDefaults }
}
export interface MarkdownLabels {
  /** Name of a block of code, for screen readers. Default: "Code" */
  code?: string;
  /** The button on it. "" leaves it out. Default: "Copy code" */
  copy?: string;
  /** Default: "Copied" */
  copied?: string;
}
export interface MarkdownProps extends MarkdownContentProps, MarkdownDefaults {
  labels?: MarkdownLabels;
}

const HEADINGS: readonly TypographyVariant[] = ["h4", "h5", "h6", "subtitle1", "subtitle2", "subtitle2"];
const WORDS = Modifier.css({ "overflow-wrap": "anywhere" });
const nothing = (): void => {};

const componentsFor = ({ colors = {}, parts = {} }: MarkdownDefaults, labels: MarkdownLabels, highlight: MarkdownContentProps["highlight"]): MarkdownComponents => ({
  code: ({ text, language }) => CodeBlock({
    code: text, language, highlight, label: labels.code, copyLabel: labels.copy, copiedLabel: labels.copied, modifier: belowOthers.overrideWith(parts.code),
  }),
  // It cannot be pressed, but says something, so it is not as pale as a control that is switched off.
  checkbox: ({ isChecked }) => Checkbox({
    checked: isChecked!, enabled: false, onCheckedChange: nothing, size: "small", contentPadding: 0,
    parts: { control: Modifier.color(isChecked ? Colors.primaryText : Colors.textSecondary).css({ "margin-top": "0.125rem" }).overrideWith(parts.checkbox) },
  }),
  table: (table, cells) => TableContainer({ variant: "outlined", contentDescription: tableNameOf(table) || undefined, modifier: belowOthers.attrs({ dir: directionOf([table]) }).overrideWith(parts.table) }, () => Table({
    caption: tableNameOf(table), parts: { caption: visuallyHidden }, size: "small", rows: table.rows.map((_, row) => row), rowKey: (row: number) => row,
    columns: table.head.map((_, column) => ({ id: String(column), header: "", headerContent: () => cells.head(column), cell: (row: number) => cells.cell(row, column), align: table.align[column] ?? undefined })),
  })),
  link: ({ href, title }, content) => Link({ href, colors: { content: colors.link }, modifier: Modifier.attrs({ title }).overrideWith(parts.link) }, content),
  divider: () => Divider({ modifier: belowOthers.overrideWith(parts.divider) }),
});

/** Internal: also for the text in an editor. */
export const modifiersFor = ({ colors = {}, parts = {}, headingVariants = HEADINGS }: MarkdownDefaults): MarkdownModifiers => {
  const headings = Array.from({ length: 6 }, (_, i) => WORDS.then(variantModifier(headingVariants[i] ?? HEADINGS[i])).then(colors.heading ? Modifier.color(colors.heading) : undefined).overrideWith(parts.heading));
  const mono = Modifier.css({ "font-family": "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace", "font-size": "0.875em" });
  const isTaskList = (items: readonly { isChecked?: boolean }[]) => items.every(({ isChecked }) => isChecked !== undefined);
  return {
    heading: ({ level }: { level: MarkdownHeading["level"] }): ModifierChain => headings[level - 1],
    paragraph: WORDS.overrideWith(parts.paragraph),
    quote: flow.css({ "border-inline-start": `4px solid ${colors.border ?? Colors.divider}`, "padding-inline-start": spacing(2), "margin-inline": "0" }).color(colors.quote ?? Colors.textSecondary).overrideWith(parts.quote),
    list: ({ isLoose, items }) => listSpacing(isLoose).css({ "padding-inline-start": isTaskList(items) ? "0" : spacing(3) }).overrideWith(parts.list),
    item: flow.then(WORDS).overrideWith(parts.item),
    task: Modifier.css({ display: "flex", "align-items": "flex-start", gap: spacing(1) }),
    // In a table, a name of code makes its column wider rather than breaking into pieces.
    codeSpan: mono.css({
      "overflow-wrap": "break-word", padding: "0.15em 0.35em", "background-color": colors.code ?? Colors.actionSelected, "box-decoration-break": "clone", "-webkit-box-decoration-break": "clone",
    }).borderRadius(Shape.borderRadius).overrideWith(parts.codeSpan),
    html: mono.color(Colors.textSecondary).overrideWith(parts.html),
    inlineHtml: mono.css({ "overflow-wrap": "anywhere" }).color(Colors.textSecondary).overrideWith(parts.html),
    image: Modifier.borderRadius(Shape.borderRadius).overrideWith(parts.image),
  };
};

/**
 * A text in Markdown in the look of Compose Material. It takes what parseMarkdown() in load() has read, or rememberMarkdown() for a text that people
 * write or that is still arriving:
 *
 *   Markdown(data.article, { headingLevel: 2 });
 *   Markdown(rememberMarkdown(answer.value, { growing: isAnswering.value }));
 *
 * Every element can be replaced with `components`. HTML in the text is shown as it was written, and never becomes part of the page.
 */
export const Markdown = (document: MarkdownDocument, props: MarkdownProps = {}): void => {
  const p = { ...props, ...lookFor("markdown", props) };
  useFlowCss();
  const look = rememberSame({ colors: rememberSame(p.colors ?? {}), parts: rememberSame(p.parts ?? {}), headingVariants: p.headingVariants });
  const labels = rememberSame(p.labels ?? {});
  const own = remember(look, labels, p.highlight, () => componentsFor(look, labels, p.highlight));
  const modifiers = remember(look, () => modifiersFor(look));
  BasicMarkdown(document, {
    components: { ...own, ...p.components }, modifiers, schemes: p.schemes, headingLevel: p.headingLevel,
    modifier: flow.then(variantModifier("body1")).color(p.colors?.content ?? Colors.textPrimary).overrideWith(lookModifier(p)).overrideWith(p.modifier),
  });
};
