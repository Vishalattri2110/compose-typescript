import { COLORS, COLORS_IN_BOTH_MODES } from "../panel/panel-css.ts";

/** The document of the stage has nothing else in it, so these are plain names. The panel brings its own styles in its shadow root. */
export const STAGE_CSS = `
:root { color-scheme: light dark; height: 100%; font: 100%/1.5 system-ui, sans-serif; }
:root[data-theme="light"] { color-scheme: light; }
:root[data-theme="dark"] { color-scheme: dark; }
* { box-sizing: border-box; }
[hidden] { display: none !important; }
body { height: 100%; margin: 0; overflow: hidden; }
.stage { ${COLORS} }
@supports (color: light-dark(#000, #fff)) { .stage { ${COLORS_IN_BOTH_MODES} } }
.stage {
  position: fixed; inset: 0 var(--right, 0px) var(--bottom, 0px) var(--left, 0px); display: flex; flex-direction: column; container: stage / inline-size;
  font-size: .8125rem; color: var(--text); background: var(--raised); direction: ltr;
}
button, select, input { min-height: 28px; margin: 0; font: inherit; color: inherit; border-radius: 6px; }
button { padding: 0 8px; background: none; border: 0; cursor: pointer; white-space: nowrap; }
button:hover { background: var(--raised); }
button:active { background: var(--line); }
button[aria-pressed="true"] { background: var(--accent); color: var(--on-accent); }
button:focus-visible, select:focus-visible, input:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
button[aria-pressed="true"]:focus-visible { outline-offset: 2px; }
select, input { background: var(--surface); border: 1px solid var(--field); }
select { padding: 0 4px; max-width: 100%; }
.icon { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.4; stroke-linecap: round; stroke-linejoin: round; }
.square { display: grid; place-items: center; width: 28px; padding: 0; }
p { margin: 0; }

.bar { position: relative; z-index: 3; display: flex; align-items: center; flex-wrap: wrap; gap: 4px 8px; padding: 6px 12px; background: var(--surface); border-bottom: 1px solid var(--line); }
.group { display: flex; align-items: center; gap: 4px; }
.px { width: 4.8em; padding: 0 6px; text-align: end; font-variant-numeric: tabular-nums; appearance: textfield; }
.px::-webkit-inner-spin-button { display: none; }
.space { flex: 1; }
/* No room to compare sizes, and hardly any for numbers. */
@container stage (max-width: 480px) { .group, .several-sizes { display: none; } }
.drop {
  position: absolute; z-index: 4; top: calc(100% + 6px); right: 12px; width: 300px; max-width: calc(100cqi - 24px); overflow: auto; overscroll-behavior: contain; padding: 12px;
  background: var(--surface); border: 1px solid var(--line); border-radius: 10px; box-shadow: 0 4px 20px rgb(0 0 0 / .22);
}
.drop dl { display: grid; grid-template-columns: max-content minmax(0, 1fr); align-items: center; gap: 6px 12px; margin: 0; }
.drop dt { color: var(--muted); }
.drop dd { margin: 0; }
.drop dd select { width: 100%; }
.drop dl + p { margin-top: 10px; color: var(--muted); }
.phone, .codes { display: grid; gap: 12px; }
figure { display: grid; gap: 6px; margin: 0; }
.code { width: 200px; max-width: 100%; justify-self: center; background: #fff; fill: #000; border-radius: 6px; }
figcaption { justify-self: center; overflow-wrap: anywhere; user-select: text; -webkit-user-select: text; }
code { font: .923em/1.5 ui-monospace, Menlo, Consolas, monospace; }
.note { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 12px; padding: 4px 12px; color: var(--muted); background: var(--surface); border-bottom: 1px solid var(--line); }
.note button { color: var(--text); border: 1px solid var(--field); }

.ruler { display: flex; flex: none; overflow-x: auto; scrollbar-width: none; background: var(--surface); border-bottom: 1px solid var(--line); }
.stretch { position: relative; flex: 1 0 max-content; display: flex; align-items: center; gap: 2px; min-height: 28px; color: var(--muted); }
.stretch + .stretch { border-inline-start: 1px solid var(--field); }
.stretch[aria-current] { background: var(--chosen); color: var(--text); }
.stretch-name { flex: 1; padding: 0 4px; text-align: center; white-space: nowrap; }
[aria-current] .stretch-name { font-weight: 650; }
.step { min-height: 26px; padding: 0 5px; font-variant-numeric: tabular-nums; }
.here { display: none; }
[aria-current] > .here { display: block; position: absolute; bottom: 0; width: 3px; height: 6px; margin-inline-start: -1px; background: var(--accent); pointer-events: none; }

.floor { position: relative; flex: 1; min-height: 0; overflow: auto; }
.spots { display: flex; justify-content: safe center; gap: 20px; width: max-content; min-width: 100%; padding: 12px; }
.spot { position: relative; flex: none; }
/* No wider than the page below it, which may be small. */
.caption { display: none; width: 0; min-width: 100%; height: 44px; color: var(--muted); white-space: pre; overflow: hidden; text-overflow: ellipsis; }
.several .caption { display: block; }
.box { overflow: hidden; background: Canvas; box-shadow: 0 0 0 1px var(--line); }
iframe { display: block; border: 0; transform-origin: 0 0; }
.dragging iframe { pointer-events: none; }
.edge { position: absolute; top: 0; bottom: 0; right: -12px; width: 12px; cursor: ew-resize; touch-action: none; }
.several .edge { top: 44px; }
.edge::before { content: ""; position: absolute; top: calc(50% - 20px); left: 4px; width: 4px; height: 40px; border-radius: 2px; background: var(--field); }
.edge:hover::before, .edge:focus-visible::before, .edge.dragged::before { background: var(--accent); }
.edge:focus { outline: none; }
.edge:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; border-radius: 4px; }
.bubble { display: none; position: absolute; top: 12px; right: 100%; margin-right: 8px; padding: 4px 10px; border-radius: 6px; background: var(--text); color: var(--surface); white-space: nowrap; font-variant-numeric: tabular-nums; pointer-events: none; }
.edge.dragged .bubble, .edge:focus-visible .bubble { display: block; }

.stage.closed { inset: 0; background: Canvas; }
.closed > :not(.floor), .closed .edge { display: none; }
.closed .floor { overflow: hidden; }
.closed .spots { height: 100%; width: 100%; padding: 0; }
.closed .spot, .closed .box { width: 100% !important; height: 100% !important; box-shadow: none; }
.closed iframe { width: 100% !important; height: 100% !important; transform: none !important; }
@media (pointer: coarse) { button, select, input { min-height: 36px; } .square { width: 36px; } .step { min-width: 36px; } }
@media (forced-colors: active) { button[aria-pressed="true"], [aria-current] { outline: 2px solid Highlight; outline-offset: -2px; } .edge::before, [aria-current] > .here { forced-color-adjust: none; background: Highlight; } }
@media print { .stage { position: static; } .stage > :not(.floor), .edge { display: none; } }
`;
