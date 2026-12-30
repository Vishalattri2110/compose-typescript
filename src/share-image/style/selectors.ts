import { CannotDraw } from "../cannot-draw.ts";
import type { CardElement } from "../element-tree.ts";
import { endOf, find, split } from "./split.ts";

/** Nothing on a picture is in one of these states. */
const NEVER = new Set([
  "hover", "focus", "focus-visible", "focus-within", "active", "target", "visited", "popover-open", "open", "modal", "fullscreen", "autofill", "-webkit-autofill",
  "placeholder-shown", "user-invalid", "user-valid", "invalid", "indeterminate", "picture-in-picture", "playing", "host", "defined",
]);
type Test = (element: CardElement) => boolean;
interface Compound { test: Test; /** How it belongs to the one in front of it. */ by: " " | ">" | "+" | "~" | null }
export interface Selector { matches: Test; pseudo: string | null; weight: number }

const known = new Map<string, Selector[]>();

const attributeTest = (text: string): Test => {
  const [, name, how, , value] = /^([\w-]+)\s*(?:([~|^$*]?=)\s*(["']?)(.*?)\3\s*i?)?$/s.exec(text.trim()) ?? [];
  if (!name) throw new CannotDraw(`the selector [${text}] is not known.`);
  return ({ attributes }) => {
    const own = attributes.get(name);
    if (own === undefined) return false;
    if (!how) return true;
    if (how === "=") return own === value;
    if (how === "~=") return own.split(/\s+/).includes(value);
    if (how === "^=") return value !== "" && own.startsWith(value);
    if (how === "$=") return value !== "" && own.endsWith(value);
    if (how === "*=") return value !== "" && own.includes(value);
    return own === value || own.startsWith(`${value}-`);
  };
};

const siblings = (element: CardElement) => element.parent?.children ?? [element];
const inside = (element: CardElement): CardElement[] => element.children.flatMap((child) => [child, ...inside(child)]);
const isDisabled = ({ attributes }: CardElement) => attributes.has("disabled");
const isAt = (formula: string, index: number): boolean => {
  if (formula === "odd") return index % 2 === 1;
  if (formula === "even") return index % 2 === 0;
  const [, step, plus] = /^(?:([+-]?\d*)n)?\s*([+-]?\s*\d+)?$/.exec(formula) ?? [];
  const [a, b] = [step === undefined ? 0 : step === "" || step === "+" ? 1 : step === "-" ? -1 : Number(step), Number((plus ?? "0").replace(/\s/g, ""))];
  return a === 0 ? index === b : (index - b) / a >= 0 && (index - b) % a === 0;
};

const pseudoClass = (name: string, argument: string | null): { test: Test; weight: number } => {
  const plain = (test: Test) => ({ test, weight: 256 });
  if (argument !== null && ["is", "where", "not", "has", "-webkit-any"].includes(name)) {
    if (name === "has") {
      const all = split(argument, ",").map((one) => ({ isChild: one.startsWith(">"), selectors: readSelectors(one.replace(/^>\s*/, "")) }));
      return plain((element) => all.some(({ isChild, selectors }) => (isChild ? element.children : inside(element)).some((child) => selectors.some(({ matches }) => matches(child)))));
    }
    const list = readSelectors(argument);
    const weight = name === "where" ? 0 : Math.max(0, ...list.map((one) => one.weight));
    const any: Test = (element) => list.some(({ matches }) => matches(element));
    return { weight, test: name === "not" ? (element) => !any(element) : any };
  }
  if (NEVER.has(name)) return plain(() => false);
  switch (name) {
    case "root": return plain((element) => !element.parent);
    case "first-child": return plain((element) => siblings(element)[0] === element);
    case "last-child": return plain((element) => siblings(element).at(-1) === element);
    case "only-child": return plain((element) => siblings(element).length === 1);
    case "nth-child": return plain((element) => isAt(argument!.toLowerCase().trim(), siblings(element).indexOf(element) + 1));
    case "first-of-type": return plain((element) => siblings(element).find(({ tag }) => tag === element.tag) === element);
    case "last-of-type": return plain((element) => siblings(element).findLast(({ tag }) => tag === element.tag) === element);
    case "empty": return plain((element) => !element.children.length && !element.text);
    case "link": case "any-link": return plain(({ tag, attributes }) => tag === "a" && attributes.has("href"));
    case "disabled": return plain(isDisabled);
    case "enabled": return plain((element) => ["button", "input", "select", "textarea"].includes(element.tag) && !isDisabled(element));
    case "checked": return plain(({ attributes }) => attributes.has("checked") || attributes.has("selected"));
    case "dir": return plain(() => argument === "ltr");
    case "lang": return plain((element) => element.language.startsWith(argument!));
    default: throw new CannotDraw(`the selector :${name} is not known.`);
  }
};

const readCompound = (text: string): { test: Test; pseudo: string | null; weight: number } => {
  const tests: Test[] = [];
  let [pseudo, weight]: [string | null, number] = [null, 0];
  for (let i = 0; i < text.length;) {
    const c = text[i];
    if (c === "*" || c === "&") {
      i++;
    } else if (c === "[") {
      const end = endOf(text, i);
      tests.push(attributeTest(text.slice(i + 1, end - 1)));
      weight += 256;
      i = end;
    } else {
      const [whole, kind, name] = /^(::?|\.|#)?((?:[\w-]|[^\x00-\x7f]|\\.)+)/.exec(text.slice(i)) ?? [];
      if (!whole) throw new CannotDraw(`the selector ${text} is not known.`);
      i += whole.length;
      let argument: string | null = null;
      if (kind?.startsWith(":") && text[i] === "(") {
        const end = endOf(text, i);
        argument = text.slice(i + 1, end - 1);
        i = end;
      }
      if (kind === "::" || (kind === ":" && (name === "before" || name === "after"))) {
        pseudo = name;
        weight += 1;
      } else if (kind === ":") {
        const { test, weight: own } = pseudoClass(name, argument);
        tests.push(test);
        weight += own;
      } else if (kind === ".") {
        tests.push(({ classes }) => classes.has(name));
        weight += 256;
      } else if (kind === "#") {
        tests.push(({ attributes }) => attributes.get("id") === name);
        weight += 65536;
      } else {
        const tag = name.toLowerCase();
        tests.push((element) => element.tag === tag);
        weight += 1;
      }
    }
  }
  return { pseudo, weight, test: (element) => tests.every((test) => test(element)) };
};

const readOne = (text: string): Selector => {
  const compounds: Compound[] = [];
  let [weight, pseudo, by]: [number, string | null, Compound["by"]] = [0, null, null];
  for (let rest = text.trim(); rest;) {
    const next = find(rest, " >+~");
    const own = next < 0 ? rest : rest.slice(0, next);
    if (own) {
      const read = readCompound(own);
      compounds.push({ test: read.test, by });
      weight += read.weight;
      pseudo = read.pseudo;
    }
    if (next < 0) break;
    const [, combinator] = /^\s*([>+~]?)\s*/.exec(rest.slice(next))!;
    by = (combinator || " ") as Compound["by"];
    rest = rest.slice(next).replace(/^\s*[>+~]?\s*/, "");
  }
  const matchesUpTo = (element: CardElement, last: number): boolean => {
    const { test, by } = compounds[last];
    if (!test(element)) return false;
    if (last === 0) return true;
    if (by === ">") return Boolean(element.parent) && matchesUpTo(element.parent!, last - 1);
    if (by === " ") {
      for (let up = element.parent; up; up = up.parent) if (matchesUpTo(up, last - 1)) return true;
      return false;
    }
    const all = siblings(element);
    const at = all.indexOf(element);
    return by === "+" ? at > 0 && matchesUpTo(all[at - 1], last - 1) : all.slice(0, at).some((one) => matchesUpTo(one, last - 1));
  };
  return { weight, pseudo, matches: (element) => matchesUpTo(element, compounds.length - 1) };
};

export const readSelectors = (text: string): Selector[] => {
  const before = known.get(text);
  if (before) return before;
  const read = split(text, ",").map(readOne);
  if (known.size < 5000) known.set(text, read);
  return read;
};
