/** Next to that of the panel, whose colors and names are used here. */
export const NETWORK_CSS = `
.parts { gap: 2px; }
.parts button[aria-pressed="true"] { background: var(--chosen); font-weight: 600; }
.pretend { display: grid; gap: 6px; padding: 8px 10px; border-bottom: 1px solid var(--line); }
.pretend.on { background: var(--often); }
.pretend form { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.pretend input { flex: 1 1 9em; }
.pretend ul { display: grid; gap: 2px; margin: 0; padding: 0; list-style: none; }
.pretend li { display: flex; align-items: center; justify-content: space-between; gap: 10px; overflow-wrap: anywhere; }
.pretend button, .form button, .network .bordered { border: 1px solid var(--field); background: var(--surface); }
.pretend button:hover, .form button:hover, .network .bordered:hover { background: var(--raised); }
.network .buttons { display: flex; flex-wrap: wrap; gap: 6px; }
.network td { overflow-wrap: anywhere; }
.network .status { width: 1%; white-space: nowrap; font-variant-numeric: tabular-nums; }
.network .bad { color: var(--error); font-weight: 600; }
.network .sign { padding: 0 6px; border-radius: 4px; background: var(--raised); color: var(--muted); white-space: nowrap; }
.network .sign.warn { background: var(--often); color: var(--warning); }
.network .why td { padding-inline-end: 10px; }
.network .why h4 { margin: 10px 0 2px; font-size: 1em; font-weight: 650; }
.network .why h4:first-child { margin-top: 0; }
.network .why ul.steps { margin: 0; }
.network .why ul.steps li { display: block; padding: 2px 0; }
.network .why ul.steps ul { margin: 0; padding-inline-start: 14px; }
.network .why .values li { display: block; }
.network .chain { display: flex; flex-wrap: wrap; align-items: center; gap: 0 6px; }
.network .chain .place:not(:first-child)::before { content: "from "; color: var(--muted); display: inline-block; white-space: pre; }
.network .problem { color: var(--error); white-space: pre-wrap; overflow-wrap: anywhere; user-select: text; }
.network section { padding: 10px; }
.network section + section { padding-top: 0; }
.network section > .muted { max-width: 60ch; margin: 4px 0 8px; }
.network section table { margin: 0 -10px; width: calc(100% + 20px); }
.form { display: grid; gap: 8px; padding: 10px; }
.form label { display: grid; gap: 2px; }
.form .fields { display: grid; gap: 8px; }
.form .pair { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; }
textarea { width: 100%; min-height: 84px; margin: 0; padding: 6px 8px; font: .923em/1.5 ui-monospace, Menlo, Consolas, monospace; color: inherit; background: var(--surface); border: 1px solid var(--field); border-radius: 6px; resize: vertical; }
textarea:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
textarea[aria-invalid="true"] { border-color: var(--error); outline-color: var(--error); }
.answer { padding: 0 10px 14px; }
.answer pre { margin: 6px 0 0; font: .923em/1.5 ui-monospace, Menlo, Consolas, monospace; white-space: pre-wrap; overflow-wrap: anywhere; user-select: text; }
.way { flex: none; min-width: 5.5em; color: var(--muted); }
.way.in { color: var(--number); }
.way.out { color: var(--accent); }
.way.dropped { color: var(--error); }
/* Everything scrolls together where there is little room, or nothing would be left for the list. */
@media (max-width: 640px) { .network { overflow: auto; overscroll-behavior: contain; } .network > .view, .network .scroll { flex: none; overflow: visible; } }
@media (forced-colors: active) { .parts button[aria-pressed="true"] { outline: 2px solid Highlight; outline-offset: -2px; } .pretend.on { border-inline-start: 4px solid Highlight; } }
`;
