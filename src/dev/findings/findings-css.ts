export const FINDINGS_CSS = `
.found { padding: 0 10px 14px; }
.found h3 { margin: 12px 0 2px; }
.found ul { margin: 0; padding: 0; list-style: none; }
.found li { display: grid; gap: 2px; padding: 8px 0; border-bottom: 1px solid var(--line); }
.found li:last-child { border-bottom: 0; }
.found .words { max-width: 72ch; font-weight: 550; overflow-wrap: anywhere; user-select: text; }
.found .what-to-do { max-width: 72ch; overflow-wrap: anywhere; user-select: text; }
.found .foot { display: flex; align-items: center; flex-wrap: wrap; gap: 0 14px; }
.found .foot button:not(.place) { min-height: 24px; margin-inline-start: -8px; }
.found .foot .price { color: var(--muted); font-variant-numeric: tabular-nums; }
`;
