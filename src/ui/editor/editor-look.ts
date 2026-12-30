import { Modifier, widgetCss, type ModifierChain } from "../../framework.ts";
import type { EditorModifiers } from "../../editor/index.ts";
import { boxLook, useMarkCss } from "../form/choice-look.ts";
import type { FieldColors } from "../form/field-look.ts";
import { lookFor, type Look } from "../look/customize.ts";
import { flow, listSpacing, useFlowCss } from "../markdown/flow.ts";
import { modifiersFor } from "../markdown/markdown.ts";
import { Colors, Shapes, Spacing, Typography } from "../theme/theme.ts";
import { textCss } from "../../building-blocks/index.ts";

/** Those of a field, and `toolbar` for the bar above the text. */
export type EditorColors = FieldColors | "toolbar";
/** `field` is the box, `text` what people write in, and `button` each button of the toolbar. */
export type EditorParts = "field" | "toolbar" | "button" | "text" | "label" | "message" | "counter";
/** The text itself looks like `Markdown`, also when a theme changes that. */
export interface EditorLook extends Look<EditorColors, EditorParts> {}
declare module "../look/customize.ts" {
  interface ComponentLooks { editor: EditorLook }
}

export const useEditorBoxCss = widgetCss("editor-box", [
  // The box shows the focus of the text, because it looks like the field.
  "@supports selector(:has(*)){[data-k-editor-box] [data-k-editor-text]:focus-visible{outline:none}[data-k-editor-box]:has([data-k-editor-text]:focus-visible){outline:2px solid var(--k-ring,CanvasText);outline-offset:2px}}",
  "@media (forced-colors:active){[data-k-editor-box]:has([aria-invalid=true]){border-width:3px!important}}",
  // On a narrow screen the buttons are one row that scrolls, because several rows would leave no room for the text.
  "[data-k-editor-bar]{scrollbar-width:none}[data-k-editor-bar]::-webkit-scrollbar{display:none}",
  `[data-k-editor-text] [data-state]{position:absolute;inset-inline:8px;bottom:8px}`,
]);

const MONOSPACE = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
const line = `1px solid ${Colors.outline}`;
const cell = Modifier.css({ border: line, padding: `${Spacing.extraSmall} ${Spacing.small}`, "text-align": "start", "vertical-align": "top" });
/** What Markdown draws with whole components has to be said here once more, because no component can be in a text that people change. */
export const textLook = (): EditorModifiers => {
  useFlowCss();
  useMarkCss();
  const markdown = modifiersFor(lookFor("markdown", {}));
  const of = (part: keyof typeof markdown) => markdown[part] as ModifierChain | undefined;
  const heading = markdown.heading as (node: { level: number }) => ModifierChain;
  const under = Modifier.css({ "margin-top": "var(--k-markdown-top,0px)" });
  return {
    heading: (level) => heading({ level }), paragraph: of("paragraph"), quote: of("quote")?.css({ "margin-inline": "0" }), item: of("item"), codeSpan: of("codeSpan"), link: Modifier.color("var(--k-link)").then(of("link")),
    list: (kind) => listSpacing(false).css({ "margin-bottom": "0", display: "grid", gap: Spacing.extraSmall, ...(kind === "task" ? { "list-style-type": "none", "padding-inline-start": "0" } : { "list-style-type": kind === "number" ? "decimal" : "disc", "padding-inline-start": "1.25em" }) }),
    task: Modifier.css({ gap: "10px" }), checkbox: boxLook(lookFor("checkbox", {})).css({ cursor: "pointer" }),
    code: under.css({ "margin-bottom": "0", "margin-inline": "0", "font-family": MONOSPACE, "font-size": "0.875rem", "line-height": "1.6", "tab-size": "2" }).padding({ horizontal: 14, vertical: 12 }).background(Colors.surfaceContainer).border(1, Colors.outline).borderRadius(Shapes.small),
    divider: under.css({ border: "0", "border-top": line, "margin-inline": "0", "margin-bottom": "0" }),
    picture: under.css({ "margin-inline": "0", "margin-bottom": "0" }), image: of("image"),
    pictureStatus: Modifier.css({ display: "flex", "flex-wrap": "wrap", "align-items": "center", gap: "8px", width: "fit-content", "max-width": "calc(100% - 16px)" }).css(textCss({ style: Typography.labelSmall })).padding({ horizontal: 10, vertical: 6 })
      .background(Colors.surfaceRaised).color(Colors.onSurface).border(1, Colors.outline).borderRadius(Shapes.small),
    pictureButton: Modifier.css({ appearance: "none", border: "0", "background-color": "transparent", cursor: "pointer", font: "inherit", "text-decoration": "underline", "text-underline-offset": "3px" }).padding({ horizontal: 2, vertical: 4 }).color(Colors.primaryText),
    tableFrame: under, table: Modifier.css({ "border-collapse": "collapse" }), headCell: cell.css({ "font-weight": "600" }).background(Colors.surfaceContainer), cell,
  };
};
export const textRoot = flow.css(textCss({ style: Typography.body }));
