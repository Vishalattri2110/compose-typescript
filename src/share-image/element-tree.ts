import type { ServerNode } from "../host/server.ts";

/** An element of the composition, together with <html> and <body> around it. */
export interface CardElement {
  tag: string;
  classes: ReadonlySet<string>;
  attributes: ReadonlyMap<string, string>;
  inline: Readonly<Record<string, string>>;
  text: string;
  language: string;
  parent: CardElement | null;
  children: CardElement[];
}

const elementOf = ({ tag, props, children }: ServerNode, parent: CardElement): CardElement => {
  const { attrs = {}, classes = [], style = {}, text = "", value, checked } = props;
  const attributes = new Map(Object.entries(attrs).filter(([, v]) => v !== null && v !== undefined && v !== false).map(([name, v]) => [name, v === true && !name.startsWith("aria-") ? "" : String(v)]));
  if (value !== undefined) attributes.set("value", value);
  if (checked) attributes.set("checked", "");
  const element: CardElement = { tag, classes: new Set(classes), attributes, inline: style, text, language: attributes.get("lang") ?? parent.language, parent, children: [] };
  element.children = children.map((child) => elementOf(child, element));
  return element;
};

/** The page around a composition. The mode is said the way an app does it. */
export const pageOf = (root: ServerNode, { mode, language }: { mode: "light" | "dark"; language: string }): CardElement => {
  const plain = { classes: new Set<string>(), inline: {}, text: "", language, children: [] };
  const html: CardElement = { ...plain, tag: "html", attributes: new Map([["data-theme", mode], ["lang", language]]), parent: null, children: [] };
  const body: CardElement = { ...plain, tag: "body", attributes: new Map(), parent: html, children: [] };
  html.children = [body];
  body.children = root.children.map((child) => elementOf(child, body));
  return html;
};

/** For errors: which element it is about, in words that can be found in the code. */
export const nameOf = (element: CardElement): string => {
  const words = (one: CardElement): string => one.text || one.children.map(words).join(" ");
  const text = words(element).trim().replace(/\s+/g, " ");
  return `<${element.tag}>${text ? ` with "${text.length > 40 ? `${text.slice(0, 40)}…` : text}"` : ""}`;
};
