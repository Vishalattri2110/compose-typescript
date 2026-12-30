import { remember } from "../../runtime/remember.ts";
import { staticCompositionLocalOf } from "../../runtime/composition-local.ts";
import { Modifier, type ModifierChain } from "../../style/modifier.ts";
import type { MarkdownComponents, MarkdownModifiers } from "./markdown-parts.ts";
import { MARKDOWN_SCHEMES } from "./safe-addresses.ts";

/** What every element of one text needs to know. */
export interface MarkdownLook {
  components: MarkdownComponents;
  modifiers: MarkdownModifiers;
  highlight: ((code: string, language: string | undefined) => void) | undefined;
  schemes: readonly string[];
  headingLevel: number;
}
export const LocalMarkdownLook = staticCompositionLocalOf<MarkdownLook>(() => ({ components: {}, modifiers: {}, highlight: undefined, schemes: MARKDOWN_SCHEMES, headingLevel: 1 }));

const isSame = (a: unknown, b: unknown): boolean => Object.is(a, b) || (typeof (a as ModifierChain | undefined)?.equals === "function" && (a as ModifierChain).equals(b as ModifierChain));
const hasSameValues = (a: object, b: object): boolean => {
  const names = Object.keys(a);
  return names.length === Object.keys(b).length && names.every((name) => name in b && isSame(a[name as never], b[name as never]));
};
/**
 * Keeps the object of the last time while everything in it is the same. An option such as `components: { ... }` is written anew each time, and without
 * this every element of a long text would run again with it.
 */
export const rememberSame = <T extends object>(value: T): T => {
  const last = remember(() => ({ value }));
  if (!hasSameValues(last.value, value)) last.value = value;
  return last.value;
};

export const modifierOf = <N extends keyof MarkdownModifiers>({ modifiers }: MarkdownLook, name: N, node: Parameters<Extract<MarkdownModifiers[N], (node: never) => unknown>>[0]): ModifierChain => {
  const given = modifiers[name] as ModifierChain | ((node: unknown) => ModifierChain) | undefined;
  return typeof given === "function" ? given(node) : given ?? Modifier;
};
