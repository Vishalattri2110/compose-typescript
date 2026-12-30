import { Icon, Modifier, widgetCss } from "../../framework.ts";
import type { EditorToolbarItem } from "../../editor/index.ts";

/** Drawn for this package, as lines on a grid of 24. */
const PATHS: Partial<Record<EditorToolbarItem, string[]>> = {
  bold: ["M7 5h6a3.5 3.5 0 0 1 0 7H7z", "M7 12h7a3.5 3.5 0 0 1 0 7H7z"], italic: ["M10 5h8", "M6 19h8", "M14.5 5l-5 14"], underline: ["M7 4v7a5 5 0 0 0 10 0V4", "M5 20h14"],
  strike: ["M4 12h16", "M16.5 7.7C16 5.9 14.3 5 12 5 9.4 5 7.6 6.2 7.6 8.2c0 .8.3 1.4.8 1.9", "M7.3 16c.5 1.9 2.3 3 4.8 3 2.8 0 4.6-1.3 4.6-3.3 0-.5-.1-.9-.3-1.2"],
  code: ["M8 7l-5 5 5 5", "M16 7l5 5-5 5"], link: ["M10 14a4 4 0 0 0 5.7 0l3.2-3.2a4 4 0 0 0-5.7-5.7L12 6.3", "M14 10a4 4 0 0 0-5.7 0l-3.2 3.2a4 4 0 0 0 5.7 5.7l1.2-1.2"],
  bulletList: ["M9 6h11", "M9 12h11", "M9 18h11", "M4.5 6h.01", "M4.5 12h.01", "M4.5 18h.01"], numberedList: ["M10 6h10", "M10 12h10", "M10 18h10", "M4 5l1.5-1v5", "M4 15.2c.2-1.6 3-1.5 3 .1 0 1.2-3 2-3 3.7h3"],
  taskList: ["M3.5 6.5L5 8l3-3.5", "M3.5 16.5L5 18l3-3.5", "M12 6.5h8", "M12 16.5h8"], quote: ["M5 5v14", "M9.5 7h10", "M9.5 12h10", "M9.5 17h6"],
  codeBlock: ["M4 5h16v14H4z", "M10 9.5L7.5 12l2.5 2.5", "M14 9.5l2.5 2.5-2.5 2.5"], divider: ["M3 12h18", "M8 6h8", "M8 18h8"], picture: ["M4 5h16v14H4z", "M4 16l4.5-4.5 4.5 4.5 2.5-2.5L20 17", "M15.5 9h.01"],
  table: ["M4 5h16v14H4z", "M4 10h16", "M11 10v9"], indent: ["M4 5h16", "M12 10h8", "M12 14h8", "M4 19h16", "M4 9.5L7.5 12 4 14.5"], outdent: ["M4 5h16", "M12 10h8", "M12 14h8", "M4 19h16", "M7.5 9.5L4 12l3.5 2.5"],
  undo: ["M8 5L4 9l4 4", "M4 9h10.5a5 5 0 0 1 0 10H10"], redo: ["M16 5l4 4-4 4", "M20 9H9.5a5 5 0 0 0 0 10H14"], clear: ["M6 5h12", "M13 5l-2.5 9", "M5 19h7", "M16 15l4 4", "M20 15l-4 4"],
};
const useIconCss = widgetCss("editor-icons", ["[data-k-editor-turns]:dir(rtl){scale:-1 1}"]);
/** These point along the line, so they turn with it. */
const TURNS = new Set<EditorToolbarItem>(["indent", "outdent", "undo", "redo", "bulletList", "taskList", "quote"]);

export const EditorIcon = (item: EditorToolbarItem): void => {
  useIconCss();
  Icon(PATHS[item] ?? [], { size: 18, modifier: TURNS.has(item) ? Modifier.attr("data-k-editor-turns", "") : undefined });
};
