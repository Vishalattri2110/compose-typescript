import { Modifier, widgetCss, type ModifierChain } from "../../framework.ts";
import type { EditorModifiers } from "../../editor/index.ts";
import { lookFor, type Look } from "../look/customize.ts";
import { flow, listSpacing, useFlowCss } from "../markdown/flow.ts";
import { modifiersFor } from "../markdown/markdown.ts";
import { paperModifier } from "../paper/paper.ts";
import type { ColorName } from "../theme/color-roles.ts";
import { Colors, FontWeights, Shape, spacing, Transitions } from "../theme/theme.ts";
import { lightDark } from "../theme/tones.ts";
import { variantModifier } from "../typography/typography.ts";

/** `border` is the line while nothing happens, `focused` that line and the label while people are in the text, and `toolbar` lies behind the buttons. */
export type EditorColors = "container" | "content" | "border" | "focused" | "label" | "error" | "helperText" | "toolbar";
/** `field` is the box, `text` what people write in, and `button` each button of the toolbar. */
export type EditorParts = "field" | "toolbar" | "button" | "text" | "label" | "helperText" | "counter";
/** The text itself looks like `Markdown`, also when a theme changes that. */
export interface EditorDefaults extends Look<EditorColors, EditorParts> {
  /** While people are in it. Default: "primary" */
  color?: ColorName;
}
declare module "../look/customize.ts" {
  interface MaterialComponents { editor: EditorDefaults }
}

const BOX = "[data-m-editor]";
const TEXT = "[data-k-editor-text]";
export const useEditorBoxCss = widgetCss("material-editor", [
  // The line lies over the box, so it gets thicker without moving the text.
  `${BOX}{position:relative}${BOX}::after{content:"";position:absolute;inset:0;pointer-events:none;border:1px solid var(--m-line,${lightDark("rgb(0 0 0/.23)", "rgb(255 255 255/.23)")});border-radius:inherit;z-index:2;transition:border-color ${Transitions.shorter} ${Transitions.easeOut}}`,
  `@media (hover:hover){${BOX}:hover::after{border-color:var(--m-line,${Colors.textPrimary})}}`,
  `${BOX}:has(${TEXT}:focus)::after{border-width:2px;border-color:var(--m-accent)}[data-m-error]>${BOX}::after{border-color:var(--m-error)}[data-m-off]>${BOX}::after{border-color:${Colors.actionDisabled}}`,
  `@supports selector(:has(*)){${BOX} ${TEXT}:focus-visible{outline:none}}[data-m-control]:has(${TEXT}:focus)>[data-m-label]{color:var(--m-accent)}`,
  // On a narrow screen the buttons are one row that scrolls, because several rows would leave no room for the text.
  "[data-m-editor-bar]{scrollbar-width:none}[data-m-editor-bar]::-webkit-scrollbar{display:none}",
  `${TEXT} [data-state]{position:absolute;inset-inline:8px;bottom:8px}`,
]);

const cell = Modifier.css({ "border-bottom": `1px solid ${Colors.divider}`, padding: "6px 16px", "text-align": "start", "vertical-align": "top" }).then(variantModifier("body2"));
/** What Markdown draws with whole components has to be said here once more, because no component can be in a text that people change. */
export const textLook = (): EditorModifiers => {
  useFlowCss();
  const markdown = modifiersFor(lookFor("markdown", {}));
  const of = (part: keyof typeof markdown) => markdown[part] as ModifierChain | undefined;
  const heading = markdown.heading as (node: { level: number }) => ModifierChain;
  const under = Modifier.css({ "margin-top": "var(--m-markdown-top,0px)", "margin-bottom": "0" });
  return {
    heading: (level) => heading({ level }), paragraph: of("paragraph"), quote: of("quote"), item: of("item"), codeSpan: of("codeSpan"), image: of("image"),
    link: Modifier.color(Colors.primaryText).css({ "text-decoration": "underline" }),
    list: (kind) => listSpacing(false).css({ "margin-bottom": "0", "list-style-type": kind === "task" ? "none" : kind === "number" ? "decimal" : "disc", "padding-inline-start": kind === "task" ? "0" : spacing(3) }),
    task: Modifier.css({ gap: spacing(1) }), checkbox: Modifier.size(18).css({ margin: "0", "margin-top": "calc((1lh - 18px) / 2)", "accent-color": Colors.primary, cursor: "pointer" }),
    code: under.then(paperModifier({ variant: "outlined" })).padding(16).css({ "margin-inline": "0", "font-family": "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace", "font-size": "0.875rem", "line-height": "1.6", "tab-size": "2" }),
    divider: under.css({ border: "0", "border-bottom": `thin solid ${Colors.divider}`, "margin-inline": "0" }), picture: under.css({ "margin-inline": "0" }),
    pictureStatus: paperModifier({ elevation: 2 }).then(variantModifier("caption")).css({ display: "flex", "flex-wrap": "wrap", "align-items": "center", gap: spacing(1), width: "fit-content", "max-width": "calc(100% - 16px)" }).padding({ horizontal: 12, vertical: 6 }),
    pictureButton: variantModifier("button").css({ appearance: "none", border: "0", "background-color": "transparent", cursor: "pointer", "font-size": "0.8125rem" }).padding({ horizontal: 4, vertical: 4 }).color(Colors.primaryText).borderRadius(Shape.borderRadius),
    tableFrame: under.then(paperModifier({ variant: "outlined" })).css({ width: "fit-content", "max-width": "100%" }), table: Modifier.css({ "border-collapse": "collapse" }), headCell: cell.css({ "font-weight": String(FontWeights.medium) }), cell,
  };
};
export const textRoot = flow.then(variantModifier("body1"));
