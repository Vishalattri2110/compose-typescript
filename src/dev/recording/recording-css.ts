export const RECORDING_CSS = `
.recording { padding: 0 10px 14px; }
.recording .summary { padding: 8px 0; }
.recording h3 { margin: 12px 0 2px; }
.recording ul { margin: 0; padding: 0; list-style: none; }
.recording [data-is-on] { background: var(--error); color: var(--surface); }
.strip { position: relative; height: 40px; margin: 0 0 6px; border-bottom: 1px solid var(--field); overflow: hidden; }
.strip i { position: absolute; bottom: 0; min-width: 2px; min-height: 2px; background: var(--accent); }
.strip i.event { top: 0; min-width: 1px; width: 1px; background: var(--number); }
.fold { display: grid; grid-template-columns: 16px minmax(0, 1fr) max-content; align-items: baseline; gap: 0 6px; width: 100%; padding: 3px 4px 3px 0; text-align: start; white-space: normal; }
.fold .arrow { align-self: center; }
.fold .what { overflow-wrap: anywhere; }
.fold .time { color: var(--muted); font-variant-numeric: tabular-nums; }
.event-line > .fold .what { font-weight: 600; }
.event-line > ul { padding-inline-start: 16px; }
.update > div { padding: 2px 0 8px 22px; }
.bars li { display: grid; grid-template-columns: minmax(0, 11fr) minmax(48px, 9fr) 5.5em; align-items: center; gap: 0 8px; min-height: 22px; }
.bars .who { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.bars .who small { color: var(--muted); font-size: .923em; }
.bars .track { position: relative; height: 10px; background: var(--raised); border-radius: 2px; }
.bars .track i { position: absolute; top: 0; bottom: 0; min-width: 2px; background: var(--accent); border-radius: 2px; }
.bars .time { text-align: end; font-variant-numeric: tabular-nums; }
.recording .less { color: var(--accent); }
.recording .more { color: var(--error); }
@container panel (max-width: 360px) { .bars li { grid-template-columns: minmax(0, 1fr) 5em; } .bars .track { grid-column: 1 / -1; grid-row: 2; height: 6px; } .fold { grid-template-columns: 16px minmax(0, 1fr); } .fold .time { grid-column: 2; } }
@media (forced-colors: active) { .strip i, .bars .track i { background: Highlight; forced-color-adjust: none; } }
`;
