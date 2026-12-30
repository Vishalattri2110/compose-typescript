/** Also for the menu, which is in the same shadow root. The colors are those of the panel. */
export const BUTTON_CSS = `
:host {
  all: initial !important; position: fixed !important; z-index: 2147483646 !important; width: 40px !important; height: 40px !important; color-scheme: light dark !important;
  --gap: 16px;
}
:host([data-corner^="bottom"]) { bottom: calc(var(--gap) + env(safe-area-inset-bottom, 0px)) !important; }
:host([data-corner^="top"]) { top: calc(var(--gap) + env(safe-area-inset-top, 0px)) !important; }
:host([data-corner$="left"]) { left: calc(var(--gap) + env(safe-area-inset-left, 0px)) !important; }
:host([data-corner$="right"]) { right: calc(var(--gap) + env(safe-area-inset-right, 0px)) !important; }
:host([data-theme="light"]) { color-scheme: light !important; }
:host([data-theme="dark"]) { color-scheme: dark !important; }
:host([hidden]) { display: none !important; }
* { box-sizing: border-box; }
[hidden] { display: none !important; }
.root {
  --surface: #fff; --raised: #f5f5f7; --text: #1d1d20; --muted: #5c5c66; --line: #d9d9de; --edge: #8a8a94; --accent: #0b6b50; --brand: #0b6b4a; --brand-second: #2fc48d;
  --error: #b3261e; --on-error: #fff; --warning: #c27200;
  font: .8125em/1.5 system-ui, sans-serif; color: var(--text); text-align: start; direction: ltr;
}
@supports (color: light-dark(#000, #fff)) {
  .root {
    --surface: light-dark(#fff, #1f1f23); --raised: light-dark(#f5f5f7, #2f2f36); --text: light-dark(#1d1d20, #ececf0); --muted: light-dark(#5c5c66, #adadb8);
    --line: light-dark(#d9d9de, #3d3d45); --edge: light-dark(#8a8a94, #7d7d88); --accent: light-dark(#0b6b50, #7fd6b4); --brand: light-dark(#0b6b4a, #e9f5ef);
    --error: light-dark(#b3261e, #ffb4ab); --on-error: light-dark(#fff, #45100c); --warning: light-dark(#c27200, #f2c879);
  }
}
button { margin: 0; font: inherit; color: inherit; background: none; border: 0; cursor: pointer; text-align: start; }
button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }

.button {
  position: relative; display: grid; place-items: center; width: 40px; height: 40px; padding: 0; border: 1px solid var(--edge); border-radius: 50%;
  background: var(--surface); box-shadow: 0 1px 4px rgb(0 0 0 / .2); touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none;
}
.button:hover, .button[aria-expanded="true"] { background: var(--raised); }
.button.dragged { cursor: grabbing; }
.logo { width: 22px; height: 22px; pointer-events: none; }
.first { fill: var(--brand); }
.second { fill: var(--brand-second); }
.has-waste { border: 2px solid var(--warning); }
.has-errors { border: 2px solid var(--error); }
.count, .dot { position: absolute; top: -5px; right: -5px; border: 2px solid var(--surface); border-radius: 10px; }
.count { min-width: 20px; height: 20px; padding: 0 4px; background: var(--error); color: var(--on-error); font-size: 11px; font-weight: 700; line-height: 16px; text-align: center; font-variant-numeric: tabular-nums; }
.dot { top: -2px; right: -2px; width: 14px; height: 14px; background: var(--warning); }
.working { position: absolute; inset: -5px; border: 2px solid transparent; border-top-color: var(--accent); border-right-color: var(--accent); border-radius: 50%; animation: turn .8s linear infinite; pointer-events: none; }
@keyframes turn { to { transform: rotate(1turn); } }

.menu {
  position: absolute; display: flex; flex-direction: column; width: 340px; max-width: calc(100vw - 2 * var(--gap)); max-height: calc(100vh - 40px - 3 * var(--gap));
  overflow: auto; overscroll-behavior: contain; background: var(--surface); border: 1px solid var(--line); border-radius: 12px; box-shadow: 0 4px 20px rgb(0 0 0 / .22);
}
@supports (height: 1dvh) { .menu { max-height: calc(100dvh - 40px - 3 * var(--gap)); } }
.menu:focus { outline: none; }
:host([data-corner^="bottom"]) .menu { bottom: calc(100% + 8px); }
:host([data-corner^="top"]) .menu { top: calc(100% + 8px); }
:host([data-corner$="left"]) .menu { left: 0; }
:host([data-corner$="right"]) .menu { right: 0; }
.part { padding: 6px; border-bottom: 1px solid var(--line); }
.part:last-child { border: 0; }
h2 { margin: 0; padding: 4px 8px; font-size: 1em; font-weight: 650; }
.nothing { margin: 0; padding: 0 8px 4px; color: var(--muted); }
ul { margin: 0; padding: 0; list-style: none; }
.finding { display: grid; grid-template-columns: 10px minmax(0, 1fr); gap: 0 8px; align-items: baseline; width: 100%; padding: 5px 8px; border-radius: 6px; }
.finding::before { content: ""; width: 10px; height: 10px; border-radius: 50%; background: var(--warning); }
.finding.error::before { background: var(--error); border-radius: 2px; }
.words { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden; overflow-wrap: anywhere; }
.line { grid-column: 2; font: .923em/1.5 ui-monospace, Menlo, Consolas, monospace; color: var(--accent); overflow-wrap: anywhere; }
dl { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 4px 12px; margin: 0; padding: 4px 8px; }
dt { color: var(--muted); }
dd { margin: 0; overflow-wrap: anywhere; user-select: text; -webkit-user-select: text; }
.why { color: var(--muted); }
.action { display: flex; align-items: center; justify-content: space-between; gap: 12px; width: 100%; min-height: 32px; padding: 0 8px; border-radius: 6px; }
button.finding:hover, .action:hover { background: var(--raised); }
.menu button:focus-visible { outline-offset: -2px; }
kbd { font: inherit; color: var(--muted); white-space: nowrap; }
@media (pointer: coarse) { .action, .finding { min-height: 44px; } }
@media (prefers-reduced-motion: reduce) { .working { animation: none; border-color: var(--accent); border-style: dashed; } }
@media (forced-colors: active) { .count, .dot, .finding::before { forced-color-adjust: none; } .working { border-color: Highlight; } }
@media print { :host { display: none !important; } }
`;
