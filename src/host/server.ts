import { isSingleValue } from "../style/css-value.ts";
import { isAria, type Host, type HostNode, type HostProps } from "./types.ts";

const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);

export const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Names cannot be escaped, so one that is made of text from people would be a way in. Browsers refuse the same. */
const ATTRIBUTE = /^[^\s"'<>/=\u0000-\u001f\u007f]+$/;
const PROPERTY = /^[\w-]+$/;
const known = new Set<string>();
const checkedName = (name: string, allowed: RegExp): string => {
  if (known.has(name)) return name;
  if (!allowed.test(name)) throw new Error(`Invalid name in HTML: ${JSON.stringify(name)}`);
  if (known.size < 1000) known.add(name);
  return name;
};

export class ServerNode {
  props: HostProps = {};
  children: ServerNode[] = [];
  constructor(readonly tag: string) {}

  inner(): string {
    return this.children.length
      ? this.children.map((c) => c.toString()).join("")
      : escapeHtml(this.props.text ?? "");
  }

  private markSelected(value: string): void {
    for (const c of this.children) {
      if (c.tag === "optgroup") c.markSelected(value);
      else if (c.tag === "option") {
        const own = String(c.props.attrs?.value ?? c.props.text ?? "");
        c.props = { ...c.props, attrs: { ...c.props.attrs, selected: own === value } };
      }
    }
  }

  toString(): string {
    const { attrs = {}, classes, style, value, checked } = this.props;
    if (this.tag === "select" && value !== undefined) this.markSelected(value);
    let out = `<${this.tag}`;
    if (classes?.length) out += ` class="${classes.join(" ")}"`;
    // The browser leaves out what is not a value, and hydration has to find the same.
    const css = Object.entries(style ?? {}).filter(([, v]) => isSingleValue(String(v))).map(([k, v]) => `${checkedName(k, PROPERTY)}:${v}`).join(";");
    if (css) out += ` style="${escapeHtml(css)}"`;
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      checkedName(k, ATTRIBUTE);
      out += v === true && !isAria(k) ? ` ${k}` : ` ${k}="${escapeHtml(String(v))}"`;
    }
    if (value !== undefined && this.tag === "input") out += ` value="${escapeHtml(value)}"`;
    if (checked) out += " checked";
    if (VOID.has(this.tag)) return `${out}>`;
    const inner = value !== undefined && this.tag === "textarea" ? escapeHtml(value) : this.inner();
    return `${out}>${inner}</${this.tag}>`;
  }
}

export class ServerHost implements Host {
  readonly interactive = false;
  create(tag: string): HostNode {
    return new ServerNode(tag);
  }
  update(node: HostNode, props: HostProps): void {
    (node as ServerNode).props = props;
  }
  append(parent: HostNode, node: HostNode): void {
    (parent as ServerNode).children.push(node as ServerNode);
  }
  place(parent: HostNode, children: HostNode[]): void {
    (parent as ServerNode).children = children as ServerNode[];
  }
}
