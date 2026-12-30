import { Element, key, Modifier, widgetCss } from "../../framework.ts";
import type { EditorToolbarItem } from "../../editor/index.ts";
import { SvgIcon } from "../icon/svg-icon.ts";

/** Drawn for this package: lines of 2 on a grid of 24, with straight ends. What begins with "*" is an area instead of a line. */
const PATHS: Partial<Record<EditorToolbarItem, string[]>> = {
  bold: ["M8 6h5.5a3 3 0 0 1 0 6H8zM8 12h6a3 3 0 0 1 0 6H8z"], italic: ["M10 5h8M6 19h8M14.4 5L9.6 19"], underline: ["M7 3v8a5 5 0 0 0 10 0V3M5 20h14"],
  strike: ["M3 12h18M16.6 7.8C16.2 6 14.5 5 12 5 9.4 5 7.6 6.2 7.6 8.2c0 .6.1 1 .4 1.4M7.2 15.8C7.6 17.8 9.4 19 12 19c2.8 0 4.6-1.3 4.6-3.3 0-.3 0-.5-.1-.7"],
  code: ["M8.7 6.7L3.4 12l5.3 5.3M15.3 6.7l5.3 5.3-5.3 5.3"], link: ["M11 8H7a4 4 0 0 0 0 8h4M13 8h4a4 4 0 0 1 0 8h-4M8 12h8"],
  bulletList: ["M9 6h12M9 12h12M9 18h12", "*M3 4.5h3v3H3zM3 10.5h3v3H3zM3 16.5h3v3H3z"], numberedList: ["M10 6h11M10 12h11M10 18h11", "M3.5 4.8H5V10M3.5 14.5H6v2.2H3.8V19.3H6.5"],
  taskList: ["M3 6l2 2 3.5-3.5M3 16l2 2 3.5-3.5M12 6h9M12 17h9"], quote: ["M4 5v14M9 7h12M9 12h12M9 17h8"], codeBlock: ["M4 5h16v14H4zM10.5 9l-3 3 3 3M13.5 9l3 3-3 3"], divider: ["M3 12h18M8 6h8M8 18h8"],
  picture: ["M4 5h16v14H4z", "*M6 17l3.5-4.5 2.5 3 3.5-4.5L18 17z"], table: ["M4 5h16v14H4zM4 10h16M11 10v9"], indent: ["M3 4h18M12 9h9M12 14h9M3 20h18", "*M3 8l4 4-4 4z"], outdent: ["M3 4h18M12 9h9M12 14h9M3 20h18", "*M7 8l-4 4 4 4z"],
  undo: ["M8.5 4.5L4 9l4.5 4.5M4.5 9H15a5 5 0 0 1 0 10h-5"], redo: ["M15.5 4.5L20 9l-4.5 4.5M19.5 9H9a5 5 0 0 0 0 10h5"], clear: ["M5 5h13M13 5l-3 10M4 20h8M15 14.5l5.5 5.5M20.5 14.5L15 20"],
};
const useIconCss = widgetCss("material-editor-icons", ["[data-m-editor-turns]:dir(rtl){scale:-1 1}"]);
/** These point along the line, so they turn with it. */
const TURNS = new Set<EditorToolbarItem>(["indent", "outdent", "undo", "redo", "bulletList", "taskList", "quote"]);

export const EditorIcon = (item: EditorToolbarItem): void => {
  useIconCss();
  SvgIcon(() => (PATHS[item] ?? []).forEach((d) => key(d, () => Element("path", { attrs: d.startsWith("*") ? { d: d.slice(1) } : { d, fill: "none", stroke: "currentColor", "stroke-width": 2 } }))),
    { fontSize: "small", modifier: TURNS.has(item) ? Modifier.attr("data-m-editor-turns", "") : undefined });
};
