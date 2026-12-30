const inherited = (values: Record<string, string>) => Object.entries(values).map(([name, initial]) => [name, { initial, isInherited: true }] as const);
const own = (values: Record<string, string>) => Object.entries(values).map(([name, initial]) => [name, { initial, isInherited: false }] as const);

/** Everything that is drawn, with the value it has where nobody says one. */
export const PROPERTIES: ReadonlyMap<string, { initial: string; isInherited: boolean }> = new Map<string, { initial: string; isInherited: boolean }>([
  ...inherited({
    color: "canvastext", "color-scheme": "normal", "font-family": "", "font-size": "16px", "font-weight": "400", "font-style": "normal", "font-variant-numeric": "normal", "line-height": "normal", "letter-spacing": "normal",
    "word-spacing": "normal", "text-align": "start", "text-transform": "none", "white-space": "normal", "overflow-wrap": "normal", "word-break": "normal", "text-wrap-style": "wrap", "text-indent": "0",
    visibility: "visible", direction: "ltr", hyphens: "manual", "text-fill": "currentcolor",
    fill: "#000", stroke: "none", "stroke-width": "1", "stroke-linecap": "butt", "stroke-linejoin": "miter", "stroke-dasharray": "none", "fill-rule": "nonzero", "fill-opacity": "1", "stroke-opacity": "1",
  }),
  ...own({
    display: "inline", position: "static", top: "auto", right: "auto", bottom: "auto", left: "auto", "z-index": "auto", float: "none", order: "0",
    width: "auto", height: "auto", "min-width": "auto", "min-height": "auto", "max-width": "none", "max-height": "none", "aspect-ratio": "auto", "box-sizing": "content-box", contain: "none",
    "margin-top": "0", "margin-right": "0", "margin-bottom": "0", "margin-left": "0", "padding-top": "0", "padding-right": "0", "padding-bottom": "0", "padding-left": "0",
    ...Object.fromEntries(["top", "right", "bottom", "left"].flatMap((side) => [[`border-${side}-width`, "medium"], [`border-${side}-style`, "none"], [`border-${side}-color`, "currentcolor"]])),
    ...Object.fromEntries(["top-left", "top-right", "bottom-right", "bottom-left"].map((corner) => [`border-${corner}-radius`, "0"])),
    "flex-direction": "row", "flex-wrap": "nowrap", "flex-grow": "0", "flex-shrink": "1", "flex-basis": "auto", "justify-content": "normal", "align-items": "normal", "align-content": "normal",
    "align-self": "auto", "justify-self": "auto", "justify-items": "normal", "row-gap": "normal", "column-gap": "normal",
    "grid-template-columns": "none", "grid-template-rows": "none", "grid-template-areas": "none", "grid-area": "auto", "grid-column-span": "1", "grid-auto-rows": "auto", "grid-auto-flow": "row", "grid-auto-columns": "auto",
    "background-color": "transparent", "background-image": "none", "background-position": "0% 0%", "background-size": "auto", "background-repeat": "repeat", "background-clip": "border-box",
    "box-shadow": "none", opacity: "1", "overflow-x": "visible", "overflow-y": "visible", "text-overflow": "clip", "line-clamp": "none", translate: "none", isolation: "auto",
    "text-decoration-line": "none", "text-decoration-color": "currentcolor", "text-decoration-style": "solid", "text-decoration-thickness": "auto", "text-underline-offset": "auto",
    "outline-width": "medium", "outline-style": "none", "outline-color": "currentcolor", "vertical-align": "baseline", "object-fit": "fill", "object-position": "50% 50%", content: "normal",
  }),
]);

/** Makes no difference on a picture: pointers, motion, scrolling, printing, and hints for the browser. */
export const WITHOUT_EFFECT = new RegExp("^(" + [
  "cursor", "transition.*", "animation.*", "(-webkit-|-moz-)?user-select", "pointer-events", "touch-action", "will-change", "scroll-.*", "scrollbar-.*", "overscroll-.*", "(-webkit-)?appearance", "caret.*", "accent-color",
  "outline-offset", "resize", "content-visibility", "contain-intrinsic.*", "container.*", "forced-color-adjust", "print-color-adjust", "text-rendering", "-webkit-font-smoothing", "-moz-osx-font-smoothing", "font-kerning", "font-synthesis.*",
  "font-optical-sizing", "font-display", "-webkit-tap-highlight-color", "-webkit-touch-callout", "-webkit-box-orient", "-webkit-text-size-adjust", "text-size-adjust", "break-.*", "page-break-.*", "orphans", "widows", "view-transition-.*",
  "anchor-name", "position-(anchor|area|try.*|visibility)", "interactivity", "interpolate-size", "transform-origin", "transform-style", "perspective-origin", "backface-visibility", "overflow-anchor", "overflow-clip-margin", "list-style.*", "quotes", "tab-size",
  "border-collapse", "border-spacing", "table-layout", "caption-side", "text-underline-position", "text-decoration-skip-ink", "background-origin", "background-attachment", "text-align-last", "column-count", "unicode-bidi", "field-sizing", "counter-.*", "image-rendering", "flood-.*", "stop-.*", "stroke-miterlimit", "grid-row", "zoom", "speak.*",
].join("|") + ")$");
/** A property that is not known does no harm with one of these. */
export const NOTHING = /^(none|normal|auto|initial|unset|inherit|0|0px|1|revert|revert-layer)$/;
