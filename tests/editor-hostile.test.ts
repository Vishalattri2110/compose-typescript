import { beforeAll, describe, expect, it } from "vitest";
import { documentFromHtml, documentFromMarkdown, documentToText, readDocument, writeDocument, type EditorDocument } from "../src/editor/index.ts";

const doc = (...children: unknown[]) => ({ type: "document", version: 1, children });
const text = (words: unknown, marks?: unknown) => ({ type: "paragraph", children: [{ type: "text", text: words, marks }] });
/** Every address in a document. */
const addressesIn = (value: unknown): string[] => (typeof value !== "object" || value === null ? [] : Object.entries(value).flatMap(([name, inner]) => (name === "href" || name === "src" ? [inner as string] : addressesIn(inner))));
/** Everything that the format has a name for. */
const NAMES = new Set(["type", "version", "children", "text", "marks", "href", "title", "level", "isChecked", "kind", "start", "items", "language", "src", "contentDescription", "width", "height", "align", "rows"]);
const namesIn = (value: unknown): string[] => (typeof value !== "object" || value === null ? [] : Array.isArray(value) ? value.flatMap(namesIn) : Object.entries(value).flatMap(([name, inner]) => [name, ...namesIn(inner)]));
const expectClean = (document: EditorDocument) => {
  expect(namesIn(document).filter((name) => !NAMES.has(name))).toEqual([]);
  for (const address of addressesIn(document)) expect(address).toMatch(/^(https?:|mailto:|tel:|\/|#|[\w.%-]+(\/|$))/i);
};

const BAD_ADDRESSES = [
  "javascript:alert(1)", "JaVaScRiPt:alert(1)", " javascript:alert(1)", "\tjavascript:alert(1)", "java\tscript:alert(1)", "java\nscript:alert(1)", "java\r\nscript:alert(1)", "\u0001javascript:alert(1)", "\u0000javascript:alert(1)", "javascript\u0000:alert(1)",
  "\u00a0javascript:alert(1)", "\u200bjavascript:alert(1)", "\u2028javascript:alert(1)", "\ufeffjavascript:alert(1)", "javascript\t:alert(1)", "javascript://example.com/%0Aalert(1)", "vbscript:msgbox(1)", "data:text/html,<script>alert(1)</script>",
  "data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==", "DATA:image/svg+xml,<svg onload=alert(1)>", "blob:https://example.com/1", "file:///etc/passwd", "view-source:https://example.com", "filesystem:https://example.com/x", "about:blank", "jar:https://x!/", "ms-word:ofe|u|https://example.com",
];

describe("addresses", () => {
  it.each(BAD_ADDRESSES)("%j is no address of a link or a picture, wherever it comes from", (address) => {
    const saved = readDocument(doc(text("words", [{ type: "link", href: address }]), { type: "picture", src: address, contentDescription: "A dog" }));
    expect(saved.document.children).toEqual([{ type: "paragraph", children: [{ type: "text", text: "words" }] }, { type: "paragraph", children: [{ type: "text", text: "A dog" }] }]);
    expect(saved.problems).toEqual(["address"]);
    const a = document.createElement("a"), img = document.createElement("img"), box = document.createElement("div");
    a.setAttribute("href", address);
    a.textContent = "words";
    img.setAttribute("src", address);
    box.append(a, img);
    for (const from of [box, box.innerHTML]) {
      const pasted = documentFromHtml(from, { remotePictures: true });
      expect(addressesIn(pasted)).toEqual([]);
      expect(documentToText(pasted)).toBe("words");
    }
    expect(addressesIn(documentFromMarkdown(`[words](<${address.replace(/[<>]/g, "\\$&")}>) ![words](<${address.replace(/[<>]/g, "\\$&")}>)`))).toEqual([]);
  });
  it("lets those through that an app allows", () => {
    expect(addressesIn(readDocument(doc(text("a", [{ type: "link", href: "ftp://example.com" }])), { schemes: ["ftp"] }).document)).toEqual(["ftp://example.com"]);
  });
  it("is no attribute of anything else", () => {
    expect(addressesIn(readDocument(doc(text("a", [{ type: "link", href: { toString: () => "javascript:alert(1)" } }, { type: "link", href: ["https://example.com"] }]))).document)).toEqual([]);
  });
});

const HOSTILE_HTML = [
  "<script>alert(1)</script>", "<img src=x onerror=alert(1)>", "<img src=1 href=1 onerror=\"javascript:alert(1)\">", "<svg onload=alert(1)><script>alert(1)</script></svg>", "<svg><a xlink:href=\"javascript:alert(1)\"><text>x</text></a></svg>", "<math><mtext><table><mglyph><style><img src=x onerror=alert(1)>",
  "<iframe src=\"javascript:alert(1)\"></iframe>", "<iframe srcdoc=\"<script>alert(1)</script>\"></iframe>", "<object data=\"javascript:alert(1)\"></object>", "<embed src=\"javascript:alert(1)\">", "<form action=\"javascript:alert(1)\"><button>go</button><input value=x></form>",
  "<a href=\"https://example.com\" onclick=\"alert(1)\" style=\"position:fixed;inset:0\" class=\"x\" id=\"y\">words</a>", "<p style=\"background:url(javascript:alert(1))\">words</p>", "<style>*{display:none}</style>", "<link rel=stylesheet href=https://evil.test/x.css>", "<base href=\"https://evil.test/\">",
  "<meta http-equiv=refresh content=\"0;url=javascript:alert(1)\">", "<noscript><p title=\"</noscript><img src=x onerror=alert(1)>\"></noscript>", "<template><img src=x onerror=alert(1)></template>", "<video><source onerror=alert(1)></video>", "<audio src=x onerror=alert(1)>", "<details open ontoggle=alert(1)>words</details>",
  "<isindex type=image src=1 onerror=alert(1)>", "<marquee onstart=alert(1)>words</marquee>", "<div contenteditable data-pm-slice=\"0 0 []\" onfocus=alert(1) autofocus tabindex=0>words</div>", "<!--<img src=\"--><img src=x onerror=alert(1)//\">", "<x onclick=alert(1)>words</x>", "<select><option>one</option></select><textarea>two</textarea>",
  "<p>a</p data=\"</p><script>alert(1)</script>\">", "<div slot=x is=evil-element part=y>words</div>", "<picture><source srcset=https://evil.test/a.png><img src=https://evil.test/b.png srcset=https://evil.test/c.png></picture>",
];
describe("HTML", () => {
  // The simulated browser tells about every file that it would have loaded, also in a document that is never shown.
  beforeAll(() => Object.assign((window as unknown as { happyDOM: { settings: object } }).happyDOM.settings, { handleDisabledFileLoadingAsSuccess: true, disableIframePageLoading: true }));
  it.each(HOSTILE_HTML)("%s leaves nothing but text", (html) => {
    const read = documentFromHtml(html);
    expectClean(read);
    expect(writeDocument(read)).not.toMatch(/on\w+=|<script|javascript:|evil-element|"(class|style|id|on\w+)"/i);
    expect(JSON.stringify(read)).not.toContain('"type":"picture"');
  });
  it("runs nothing and does not touch the page", () => {
    const before = document.documentElement.outerHTML;
    for (const html of HOSTILE_HTML) documentFromHtml(html, { remotePictures: true });
    expect(document.documentElement.outerHTML).toBe(before);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
  it("is read however deep and long it is", () => {
    const deep = documentFromHtml(`${"<div><blockquote>".repeat(400)}core${"</blockquote></div>".repeat(400)}`);
    expect(documentToText(deep)).toContain("core");
    let depth = 0;
    for (let at = deep.children; at[0]?.type === "quote"; at = at[0].children) depth++;
    expect(depth).toBeLessThanOrEqual(50);
    const start = performance.now();
    // Some 6,000 letters that ask for 300 million cells.
    const wide = documentFromHtml(`<table><tr>${"<td colspan=1000 rowspan=1000>x</td>".repeat(100)}</tr>${"<tr><td>y</td></tr>".repeat(200)}</table>`);
    expect(JSON.stringify(wide).length).toBeLessThan(2_000_000);
    expect(documentToText(wide).match(/y/g)).toHaveLength(200);
    expect(performance.now() - start).toBeLessThan(8000);
  });
});

describe("a saved document", () => {
  it("is empty when there is nothing, and says so when it cannot be read", () => {
    for (const nothing of [null, undefined, "", "  \n"]) expect(readDocument(nothing)).toEqual({ document: doc(), problems: [] });
    for (const wrong of ["{", "words", "null", "[]", 5, true, [], {}, { type: "document" }, { type: "document", version: 1, children: {} }, { type: "doc", content: [] }, () => {}, Symbol("x")]) expect(readDocument(wrong).problems, String(wrong)).toEqual(["unreadable"]);
  });
  it("cannot reach into Object.prototype, nor is it read from there", () => {
    const tricks = [
      '{"type":"document","version":1,"children":[{"type":"paragraph","children":[{"type":"text","text":"a","__proto__":{"polluted":1},"constructor":{"prototype":{"polluted":1}}}]}],"__proto__":{"polluted":1}}',
      '{"type":"document","version":1,"children":[{"__proto__":{"type":"picture","src":"https://evil.test/x.png"}},{"type":"__proto__"},{"type":"constructor"},{"type":"toString"},{"type":"hasOwnProperty","text":"b"}]}',
      '{"type":"document","version":1,"children":[{"type":"paragraph","children":[{"type":"text","text":"c","marks":[{"type":"__proto__"},{"type":"constructor"},{"type":"valueOf"}]}]}]}',
    ];
    for (const trick of tricks) {
      const { document } = readDocument(trick);
      expectClean(document);
      expect(Object.getPrototypeOf(document)).toBe(Object.prototype);
    }
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    const inherited = Object.assign(Object.create({ type: "picture", src: "https://evil.test/x.png" }), { text: "own" });
    expect(readDocument(doc(inherited)).document.children).toEqual([{ type: "paragraph", children: [{ type: "text", text: "own" }] }]);
  });
  it("takes nothing that the engine of the editor would take and this format does not know", () => {
    const { document, problems } = readDocument({ type: "document", version: 1, children: [
      { type: "bullet_list", content: [{ type: "list_item", content: [{ type: "text", text: "lost?" }] }], text: "kept" }, { type: "paragraph", attrs: { style: "color:red", onclick: "x" }, children: [{ type: "text", text: "a", attrs: { x: 1 }, marks: [{ type: "strong" }, { type: "bold", attrs: { class: "x" } }] }] },
      { type: "image", attrs: { src: "javascript:alert(1)" } }, { type: "heading", level: "1 onclick=alert(1)", children: [{ type: "text", text: "h" }] }, { type: "heading", level: 7, children: [] }, { type: "code", text: "c", language: "ts\" onload=\"x" },
      { type: "list", kind: "evil", start: "1", items: [{ type: "item", isChecked: "yes", children: [] }] }, { type: "picture", src: "/a.png", contentDescription: { a: 1 }, width: "100%", height: Infinity, srcset: "x" }, { type: "table", align: ["left;x"], rows: [[[{ type: "text", text: "1" }]], "x", [[], []]] },
    ] });
    expectClean(document);
    expect(problems).toEqual(["unknown"]);
    expect(document.children).toEqual([
      { type: "paragraph", children: [{ type: "text", text: "kept" }] }, { type: "paragraph", children: [{ type: "text", text: "a", marks: [{ type: "bold" }] }] }, { type: "paragraph", children: [{ type: "text", text: "h" }] }, { type: "paragraph", children: [] }, { type: "code", text: "c" },
      { type: "list", kind: "bullet", items: [{ type: "item", children: [{ type: "paragraph", children: [] }] }] }, { type: "picture", src: "/a.png", contentDescription: "" }, { type: "table", align: [null, null], rows: [[[{ type: "text", text: "1" }], []], [[], []]] },
    ]);
  });
  it("from a newer editor keeps its text", () => {
    const { document, problems } = readDocument({ type: "document", version: 2, children: [
      { type: "callout", tone: "warning", children: [{ type: "paragraph", children: [{ type: "text", text: "Mind " }, { type: "mention", id: "7", text: "@Ada" }] }, { type: "paragraph", children: [{ type: "text", text: "the gap" }] }] },
      { type: "paragraph", children: [{ type: "text", text: "Hi " }, { type: "mention", id: "7", text: "@Ada" }, { type: "text", text: "!", marks: [{ type: "comment", id: "1" }] }] },
    ] });
    expect(problems).toEqual(["version", "unknown"]);
    expect(documentToText(document)).toBe("Mind @Ada\nthe gap\n\nHi @Ada!");
  });
  it("has its limits for letters, depth, and nodes, and says which one was reached", () => {
    const { document, problems } = readDocument(doc(text("12345"), text("67890"), text("more")), { maxLength: 7 });
    expect([documentToText(document), problems]).toEqual(["12345\n\n67", ["length"]]);
    let deep: unknown = text("core");
    for (let i = 0; i < 100_000; i++) deep = { type: i % 2 ? "quote" : "list", kind: "bullet", ...(i % 2 ? { children: [deep] } : { items: [{ type: "item", children: [deep] }] }) };
    const read = readDocument(doc(deep));
    expect([documentToText(read.document).includes("core"), read.problems]).toEqual([true, ["depth"]]);
    const many = readDocument({ type: "document", version: 1, children: Array.from({ length: 300_000 }, () => ({ type: "divider" })) });
    expect([many.document.children.length, many.problems]).toEqual([200_000, ["nodes"]]);
    const uneven = readDocument({ type: "document", version: 1, children: [{ type: "table", align: [], rows: [Array.from({ length: 10_000 }, () => []), ...Array.from({ length: 10_000 }, () => [[]])] }] });
    expect(uneven.problems).toEqual(["nodes"]);
  });
  it("has no signs that nobody can type, and no halves of a character", () => {
    expect(readDocument(doc(text("a\u0000b\u0007c\ud83dd\u{1f600}\ue000"))).document.children).toEqual([{ type: "paragraph", children: [{ type: "text", text: "abc\ufffdd\u{1f600}\ue000" }] }]);
  });
  it("comes back the same, however often it is written and read", () => {
    const given = readDocument(doc(text("a\nb", [{ type: "code" }, { type: "bold" }, { type: "link", href: "/x", title: "t" }]), { type: "code", text: "x", language: "c++" })).document;
    expect(readDocument(writeDocument(given))).toEqual({ document: given, problems: [] });
    expect(writeDocument(readDocument(doc(text(""))).document)).toBe("");
  });
});
