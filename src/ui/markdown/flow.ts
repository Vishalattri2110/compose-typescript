import { Modifier, widgetCss, type ModifierChain } from "../../framework.ts";
import { Spacing } from "../theme/theme.ts";

const FLOW = "[data-k-markdown]";
/** How far an element is below the one before it. */
const TOP = "--k-markdown-top";
/**
 * Room between what follows each other, also around elements that somebody put in the place of ours. In rules rather than classes, because only the
 * page knows which one is the first.
 */
export const useFlowCss = widgetCss("markdown", [
  `${FLOW}>*{margin-block:0;${TOP}:0px}${FLOW}>*+*{${TOP}:${Spacing.large};margin-top:var(${TOP})}`,
  `${FLOW}>*+:is(h1,h2,h3){${TOP}:calc(${Spacing.large} * 2)}${FLOW}>*+:is(h4,h5,h6){${TOP}:calc(${Spacing.large} * 1.5)}`,
  `${FLOW}>:is(h1,h2,h3,h4,h5,h6)+:not(h1,h2,h3,h4,h5,h6){${TOP}:${Spacing.small}}`,
  // Without empty lines between them, items and what is inside of them stay together.
  `[data-k-markdown-list=tight]>${FLOW}>*+*{${TOP}:${Spacing.extraSmall}}`,
]);
export const flow = Modifier.attr("data-k-markdown", "");
/** For components that say themselves that they have no margin. */
export const belowOthers = Modifier.css({ "margin-top": `var(${TOP},0px)` });
/** Its one column is never wider than the list, so code in an item scrolls by itself. */
export const listSpacing = (isLoose: boolean): ModifierChain => Modifier.attr("data-k-markdown-list", isLoose ? "loose" : "tight").css({ "grid-template-columns": "minmax(0,1fr)" });
