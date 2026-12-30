import type { MarkdownBlock, MarkdownDocument, MarkdownInline } from "../src/markdown/index.ts";

/** Writes a tree as the HTML of the CommonMark examples, to compare the two. The framework itself never makes a string of HTML from Markdown. */
const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const address = (href: string) => escape(href.replace(/%(?![\da-f]{2})|[^\w;/?:@&=+$,\-.!~*'()#%]+/gi, (part) => (part === "%" ? "%25" : encodeURI(part).replace(/%25(?=[\da-f]{2})/gi, "%25"))));
const title = (text?: string) => (text === undefined ? "" : ` title="${escape(text)}"`);

export const inlineHtml = (nodes: readonly MarkdownInline[]): string => nodes.map((node) => {
  switch (node.type) {
    case "text": return escape(node.text);
    case "emphasis": return `<em>${inlineHtml(node.children)}</em>`;
    case "strong": return `<strong>${inlineHtml(node.children)}</strong>`;
    case "strike": return `<del>${inlineHtml(node.children)}</del>`;
    case "codeSpan": return `<code>${escape(node.text)}</code>`;
    case "link": return `<a href="${address(node.href)}"${title(node.title)}>${inlineHtml(node.children)}</a>`;
    case "image": return `<img src="${address(node.src)}" alt="${escape(node.alt)}"${title(node.title)} />`;
    case "lineBreak": return "<br />\n";
    case "inlineHtml": return node.text;
  }
}).join("");

const blockHtml = (node: MarkdownBlock, isTight = false): string => {
  switch (node.type) {
    case "paragraph": return isTight ? inlineHtml(node.children) : `<p>${inlineHtml(node.children)}</p>\n`;
    case "heading": return `<h${node.level}>${inlineHtml(node.children)}</h${node.level}>\n`;
    case "quote": return `<blockquote>\n${node.children.map((child) => blockHtml(child)).join("")}</blockquote>\n`;
    case "code": return `<pre><code${node.language ? ` class="language-${escape(node.language)}"` : ""}>${escape(node.text)}${node.text ? "\n" : ""}</code></pre>\n`;
    case "html": return `${node.text}\n`;
    case "divider": return "<hr />\n";
    case "list": {
      const tag = node.isOrdered ? "ol" : "ul";
      const items = node.items.map((item) => {
        const checkbox = item.isChecked === undefined ? "" : `<input ${item.isChecked ? 'checked="" ' : ""}disabled="" type="checkbox"> `;
        const parts = item.children.map((child, i) => {
          const html = blockHtml(child, !node.isLoose);
          return child.type === "paragraph" && !node.isLoose ? (i < item.children.length - 1 ? `${html}\n` : html) : `${i === 0 ? "\n" : ""}${html}`;
        });
        return `<li>${checkbox}${parts.join("")}</li>\n`;
      });
      return `<${tag}${node.start === undefined ? "" : ` start="${node.start}"`}>\n${items.join("")}</${tag}>\n`;
    }
    case "table": {
      const align = (i: number) => (node.align[i] ? ` align="${{ start: "left", center: "center", end: "right" }[node.align[i]]}"` : "");
      const row = (cells: MarkdownInline[][], tag: string) => `<tr>\n${cells.map((cell, i) => `<${tag}${align(i)}>${inlineHtml(cell)}</${tag}>\n`).join("")}</tr>\n`;
      const body = node.rows.length ? `<tbody>\n${node.rows.map((cells) => row(cells, "td")).join("")}</tbody>\n` : "";
      return `<table>\n<thead>\n${row(node.head, "th")}</thead>\n${body}</table>\n`;
    }
  }
};
export const markdownHtml = (document: MarkdownDocument): string => document.children.map((block) => blockHtml(block)).join("");
