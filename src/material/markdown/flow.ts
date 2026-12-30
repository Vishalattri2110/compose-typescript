import { Modifier, widgetCss, type ModifierChain } from "../../framework.ts";
import { spacing } from "../theme/theme.ts";

const FLOW = "[data-m-markdown]";
/** How far an element is below the one before it. */
const TOP = "--m-markdown-top";
/**
 * Room between what follows each other, also around elements that somebody put in the place of ours. In rules rather than classes, because only the
 * page knows which one is the first.
 */
export const useFlowCss = widgetCss("material-markdown", [
  `${FLOW}>*{margin-block:0;${TOP}:0px}${FLOW}>*+*{${TOP}:${spacing(2)};margin-top:var(${TOP})}`,
  `${FLOW}>*+:is(h1,h2,h3){${TOP}:${spacing(4)}}${FLOW}>*+:is(h4,h5,h6){${TOP}:${spacing(3)}}`,
  `${FLOW}>:is(h1,h2,h3,h4,h5,h6)+:not(h1,h2,h3,h4,h5,h6){${TOP}:${spacing(1)}}`,
  // Without empty lines between them, items and what is inside of them stay together.
  `[data-m-markdown-list=tight]>${FLOW}>*+*{${TOP}:${spacing(0.5)}}`,
]);
export const flow = Modifier.attr("data-m-markdown", "");
/** For components that say themselves that they have no margin. */
export const belowOthers = Modifier.css({ "margin-top": `var(${TOP},0px)` });
/** Its one column is never wider than the list, so code in an item scrolls by itself. */
export const listSpacing = (isLoose: boolean): ModifierChain =>
  Modifier.attr("data-m-markdown-list", isLoose ? "loose" : "tight").css({ display: "grid", "grid-template-columns": "minmax(0,1fr)", gap: spacing(isLoose ? 1.5 : 0.5) });
