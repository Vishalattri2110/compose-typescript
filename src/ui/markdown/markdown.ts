import { BasicCheckbox, Modifier, remember, visuallyHidden, type ModifierChain, type TextStyle } from "../../framework.ts";
import { directionOf, rememberSame, tableNameOf, textCss } from "../../building-blocks/index.ts";
import {
  BasicMarkdown, type MarkdownComponents, type MarkdownContentProps, type MarkdownDocument, type MarkdownHeading, type MarkdownModifiers,
} from "../../markdown/index.ts";
import { CodeBlock } from "../code/code-block.ts";
import { HorizontalDivider } from "../content/divider.ts";
import { boxLook, useMarkCss } from "../form/choice-look.ts";
import { lookFor, lookModifier, type Look } from "../look/customize.ts";
import { Table } from "../table/table.ts";
import { BulletList, NumberedList } from "../text/list.ts";
import { Colors, Shapes, Spacing, Typography } from "../theme/theme.ts";
import { belowOthers, flow, listSpacing, useFlowCss } from "./flow.ts";

/** `border` is the line next to a quote, and `code` what lies behind code in a text. */
export type MarkdownColors = "content" | "heading" | "link" | "quote" | "border" | "code";
export type MarkdownParts = "heading" | "paragraph" | "quote" | "list" | "item" | "checkbox" | "code" | "codeSpan" | "table" | "divider" | "html" | "link" | "image";
/** Code, tables, lists, and checkboxes look like those of the theme. `parts` are on top of that. */
export interface MarkdownLook extends Look<MarkdownColors, MarkdownParts> {}
declare module "../look/customize.ts" {
  interface ComponentLooks { markdown: MarkdownLook }
}
export interface MarkdownLabels {
  /** Name of a block of code, for screen readers. Default: "Code" */
  code?: string;
  /** The button on it. "" leaves it out. Default: "Copy code" */
  copy?: string;
  /** Default: "Copied" */
  copied?: string;
}
export interface MarkdownProps extends MarkdownContentProps, MarkdownLook {
  labels?: MarkdownLabels;
}

const HEADINGS: Record<MarkdownHeading["level"], TextStyle> = {
  1: Typography.headline, 2: Typography.headlineSmall, 3: Typography.title, 4: Typography.titleSmall, 5: Typography.label, 6: Typography.labelSmall,
};
const WORDS = Modifier.css({ "overflow-wrap": "anywhere" });
const MONOSPACE = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
const nothing = (): void => {};

/** The names of the first column are no names of rows here, so its cells look like the others. */
const componentsFor = ({ parts = {} }: MarkdownLook, labels: MarkdownLabels, highlight: MarkdownContentProps["highlight"]): MarkdownComponents => ({
  code: ({ text, language }) => CodeBlock({
    code: text, language, highlight, label: labels.code, copyLabel: labels.copy, copiedLabel: labels.copied, modifier: belowOthers.overrideWith(parts.code),
    // Long lines scroll below the button.
    parts: { copy: Modifier.background(lookFor("codeBlock", {}).colors?.container ?? Colors.surfaceContainer) },
  }),
  list: (node, content) => {
    const { isOrdered, isLoose, start, items } = node;
    const isTaskList = items.every(({ isChecked }) => isChecked !== undefined);
    const attrs = Modifier.attrs({ start, dir: directionOf(items), role: isTaskList ? "list" : undefined });
    const p = { gap: isLoose ? Spacing.medium : Spacing.extraSmall, marker: isTaskList ? "none" : undefined, modifier: listSpacing(isLoose).then(isTaskList ? Modifier.padding(0) : undefined).then(attrs).overrideWith(parts.list) };
    if (isOrdered) NumberedList(p, content);
    else BulletList(p, content);
  },
  checkbox: ({ isChecked }) => {
    useMarkCss();
    BasicCheckbox({ checked: isChecked!, enabled: false, onCheckedChange: nothing, modifier: boxLook(lookFor("checkbox", {}), false).css({ cursor: "default" }).overrideWith(parts.checkbox) });
  },
  table: (table, cells) => Table({
    caption: tableNameOf(table), parts: { caption: visuallyHidden }, modifier: belowOthers.attrs({ dir: directionOf([table]) }).overrideWith(parts.table),
    rows: table.rows.map((_, row) => row), rowKey: (row: number) => row,
    columns: table.head.map((_, column) => ({ id: String(column), header: "", headerContent: () => cells.head(column), cell: (row: number) => cells.cell(row, column), align: table.align[column] ?? undefined })),
  }),
  divider: () => HorizontalDivider({ modifier: belowOthers.overrideWith(parts.divider) }),
});

/** Internal: also for the text in an editor. */
export const modifiersFor = ({ colors = {}, parts = {} }: MarkdownLook): MarkdownModifiers => {
  const headings = Object.fromEntries(Object.entries(HEADINGS).map(([level, style]) => [level, WORDS.css(textCss({ style })).then(colors.heading ? Modifier.color(colors.heading) : undefined).overrideWith(parts.heading)]));
  const mono = Modifier.css({ "font-family": MONOSPACE, "font-size": "0.875em" });
  return {
    heading: ({ level }) => headings[level] as ModifierChain,
    paragraph: WORDS.overrideWith(parts.paragraph),
    quote: flow.css({ "border-inline-start": `3px solid ${colors.border ?? Colors.outline}`, "padding-inline-start": Spacing.large }).color(colors.quote ?? Colors.muted).overrideWith(parts.quote),
    item: flow.then(WORDS).overrideWith(parts.item),
    task: Modifier.css({ display: "flex", "align-items": "flex-start", gap: "10px" }),
    // In a table, a name of code makes its column wider rather than breaking into pieces.
    codeSpan: mono.css({ "overflow-wrap": "break-word", padding: "0.15em 0.35em", "box-decoration-break": "clone", "-webkit-box-decoration-break": "clone" }).background(colors.code ?? Colors.surfaceContainerHigh).borderRadius(Shapes.extraSmall).overrideWith(parts.codeSpan),
    html: mono.color(Colors.muted).overrideWith(parts.html),
    inlineHtml: mono.css({ "overflow-wrap": "anywhere" }).color(Colors.muted).overrideWith(parts.html),
    link: (colors.link ? Modifier.color(colors.link) : Modifier).overrideWith(parts.link),
    image: Modifier.borderRadius(Shapes.small).overrideWith(parts.image),
  };
};

/**
 * A text in Markdown in the look of Compose UI. It takes what parseMarkdown() in load() has read, or rememberMarkdown() for a text that people write
 * or that is still arriving:
 *
 *   Markdown(data.article, { headingLevel: 2 });
 *   Markdown(rememberMarkdown(answer.value, { growing: isAnswering.value }));
 *
 * Every element can be replaced with `components`. HTML in the text is shown as it was written, and never becomes part of the page.
 */
export const Markdown = (document: MarkdownDocument, props: MarkdownProps = {}): void => {
  const p = { ...props, ...lookFor("markdown", props) };
  useFlowCss();
  const look = rememberSame({ colors: rememberSame(p.colors ?? {}), parts: rememberSame(p.parts ?? {}) });
  const labels = rememberSame(p.labels ?? {});
  const own = remember(look, labels, p.highlight, () => componentsFor(look, labels, p.highlight));
  const modifiers = remember(look, () => modifiersFor(look));
  BasicMarkdown(document, {
    components: { ...own, ...p.components }, modifiers, schemes: p.schemes, headingLevel: p.headingLevel,
    modifier: flow.css(textCss({ style: Typography.body })).color(p.colors?.content ?? Colors.onSurface).overrideWith(lookModifier(p)).overrideWith(p.modifier),
  });
};
