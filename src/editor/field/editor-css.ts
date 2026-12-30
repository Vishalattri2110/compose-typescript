import { widgetCss } from "../../style/css-registry.ts";

const TEXT = "[data-k-editor-text]";
/** What the engine needs to work, and nothing about how it looks. It is the same before the engine is there, so nothing moves. */
export const useEditorCss = widgetCss("editor", [
  `${TEXT}{position:relative;overflow-wrap:break-word;white-space:pre-wrap;white-space:break-spaces;font-variant-ligatures:none;min-width:0}${TEXT}:focus-visible{outline-offset:2px}`,
  `${TEXT} pre{white-space:pre;overflow-x:auto}${TEXT} pre code{font:inherit}${TEXT} [data-k-table]{overflow-x:auto;white-space:normal}`,
  // Before the first letter. The line below it is empty, so it takes no room of its own.
  `${TEXT}[data-k-empty]>:first-child::before{content:var(--k-editor-placeholder);color:var(--k-placeholder,GrayText);float:inline-start;height:0;pointer-events:none}`,
  `${TEXT} img.ProseMirror-separator{display:inline!important;border:none!important;margin:0!important;width:0!important;height:0!important}`,
  `${TEXT} .ProseMirror-selectednode{outline:2px solid var(--k-ring,CanvasText);outline-offset:2px}${TEXT}.ProseMirror-hideselection *::selection{background:transparent}${TEXT}.ProseMirror-hideselection{caret-color:transparent}`,
  `${TEXT} [data-k-task]{display:flex;align-items:flex-start;gap:0.5em}${TEXT} [data-k-task]>span{flex-shrink:0;user-select:none;-webkit-user-select:none}${TEXT} [data-k-task]>div{flex:1 1 0;min-width:0}`,
  // What there is to say lies on the picture, and makes room for itself where that is too small.
  `${TEXT} [data-k-picture]{display:grid;grid-template-columns:minmax(0,1fr);width:fit-content;max-width:100%}${TEXT} [data-k-picture]>*{grid-area:1/1}${TEXT} [data-k-picture] img{display:block;max-width:100%;height:auto}${TEXT} [data-k-picture]>[data-state]{align-self:end}`,
  `${TEXT} [data-k-progress]{inline-size:6em;block-size:4px;overflow:hidden}${TEXT} [data-k-progress]>div{block-size:100%;background:currentColor;forced-color-adjust:none}`,
  // A browser without scripts gets a plain field instead.
  "@media (scripting:none){[data-k-needs-script]{display:none!important}}",
]);
