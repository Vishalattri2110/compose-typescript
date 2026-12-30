# compose-typescript/markdown

## Composables

```text
BasicMarkdown(document: { type: "document"; children: MarkdownBlock[]; limited?: MarkdownLimit[] }, props?)
BasicMarkdown props: modifiers?: MarkdownModifiers; components?: MarkdownComponents; highlight?: (code: string, language: string | undefined) => void; schemes?: readonly string[]; headingLevel?: 1 | 2 | 3 | 4 | 5 | 6; modifier?
```

## Composables that return a value

```text
rememberMarkdown(text: string, options?): MarkdownDocument
rememberMarkdown options: isGrowing?: boolean; entities?: EntityLookup; linksAddresses?: boolean; idPrefix?: string; maxLength?: number; maxDepth?: number; maxCells?: number; maxReferenceLength?: number; maxNodes?: number
rememberSame(value: T): T
```

## Functions, classes, and constants

```text
MARKDOWN_SCHEMES: readonly string[]
allEntities(name: string): string | undefined
commonEntities(name: string): string | undefined
directionOf(nodes: readonly MarkdownNode[]): "ltr" | "rtl" | undefined
headingsOf(options: { type: "document"; children: MarkdownBlock[]; limited?: MarkdownLimit[] }): MarkdownHeadingInfo[]
parseMarkdown(text: string, options?): MarkdownDocument
parseMarkdown options: entities?: EntityLookup; linksAddresses?: boolean; idPrefix?: string; maxLength?: number; maxDepth?: number; maxCells?: number; maxReferenceLength?: number; maxNodes?: number
tableNameOf(options): string
tableNameOf options: type: "table"; align: MarkdownAlign[]; head: MarkdownInline[][]; rows: MarkdownInline[][][]
textOf(nodes: readonly MarkdownNode[]): string
```

## Types

```text
type EntityLookup = (name: string) => string | undefined
type MarkdownAlign = "start" | "center" | "end" | null
type MarkdownBlock: type: "code" or "divider" or "heading" or "html" or "list" or "paragraph" or "quote" or "table"; text?: string; language?: string; meta?: string; level?: 1 | 2 | 3 | 4 | 5 | 6; id?: string; children?: MarkdownInline[] or MarkdownBlock[]; isOrdered?: boolean; start?: number
type MarkdownBlock: isLoose?: boolean; items?: MarkdownItem[]; align?: MarkdownAlign[]; head?: MarkdownInline[][]; rows?: MarkdownInline[][][]
type MarkdownCells: head: (column: number) => void; cell: (row: number, column: number) => void
type MarkdownCode: type: "code"; text: string; language?: string; meta?: string
type MarkdownCodeSpan: type: "codeSpan"; text: string
type MarkdownComponents: heading?: (heading: MarkdownHeading, content: Content) => void; paragraph?: (paragraph: MarkdownParagraph, content: Content) => void; quote?: (quote: MarkdownQuote, content: Content) => void; list?: (list: MarkdownList, content: Content) => void
type MarkdownComponents: item?: (item: MarkdownItem, content: Content) => void; checkbox?: (item: MarkdownItem) => void; code?: (code: MarkdownCode) => void; table?: (table: MarkdownTable, cells: MarkdownCells) => void; divider?: (divider: MarkdownDivider) => void
type MarkdownComponents: html?: (html: MarkdownHtml) => void; link?: (link: MarkdownLink, content: Content) => void; image?: (image: MarkdownImage) => void; codeSpan?: (code: MarkdownCodeSpan) => void; emphasis?: (mark: MarkdownMark, content: Content) => void
type MarkdownComponents: strong?: (mark: MarkdownMark, content: Content) => void; strike?: (mark: MarkdownMark, content: Content) => void; inlineHtml?: (html: MarkdownInlineHtml) => void
type MarkdownContentProps: components?: MarkdownComponents; highlight?: (code: string, language: string | undefined) => void; schemes?: readonly string[]; headingLevel?: 1 | 2 | 3 | 4 | 5 | 6; modifier?
type MarkdownDivider: type: "divider"
type MarkdownDocument: type: "document"; children: MarkdownBlock[]; limited?: MarkdownLimit[]
type MarkdownHeading: type: "heading"; level: 1 | 2 | 3 | 4 | 5 | 6; id: string; children: MarkdownInline[]
type MarkdownHeadingInfo: id: string; level: MarkdownHeading["level"]; text: string
type MarkdownHtml: type: "html"; text: string
type MarkdownImage: type: "image"; src: string; alt: string; title?: string
type MarkdownInline: type: "codeSpan" or "image" or "inlineHtml" or "lineBreak" or "link" or "emphasis" | "strong" | "strike" or "text"; text?: string; src?: string; alt?: string; title?: string; href?: string; children?: MarkdownInline[]
type MarkdownInlineHtml: type: "inlineHtml"; text: string
type MarkdownItem: type: "item"; children: MarkdownBlock[]; isChecked?: boolean
type MarkdownLimit = "length" | "depth" | "cells" | "references" | "nodes"
type MarkdownLimits: maxLength?: number; maxDepth?: number; maxCells?: number; maxReferenceLength?: number; maxNodes?: number
type MarkdownLineBreak: type: "lineBreak"
type MarkdownLink: type: "link"; href: string; children: MarkdownInline[]; title?: string
type MarkdownList: type: "list"; isOrdered: boolean; isLoose: boolean; items: MarkdownItem[]; start?: number
type MarkdownMark: type: "emphasis" | "strong" | "strike"; children: MarkdownInline[]
type MarkdownModifiers: heading?: Part<MarkdownHeading>; paragraph?: Part<MarkdownParagraph>; quote?: Part<MarkdownQuote>; list?: Part<MarkdownList>; item?: Part<MarkdownItem>; task?: Part<MarkdownItem>; checkbox?: Part<MarkdownItem>; code?: Part<MarkdownCode>; tableFrame?: Part<MarkdownTable>
type MarkdownModifiers: table?: Part<MarkdownTable>; headCell?: Part<MarkdownTable>; cell?: Part<MarkdownTable>; divider?: Part<MarkdownDivider>; html?: Part<MarkdownHtml>; link?: Part<MarkdownLink>; image?: Part<MarkdownImage>; codeSpan?: Part<MarkdownCodeSpan>
type MarkdownModifiers: inlineHtml?: Part<MarkdownInlineHtml>
type MarkdownNode: type: "code" or "codeSpan" or "divider" or "heading" or "html" or "image" or "inlineHtml" or "item" or "lineBreak" or "link" or "list" or "emphasis" | "strong" | "strike" or "paragraph" or "quote" or "table" or "text"; text?: string; language?: string; meta?: string
type MarkdownNode: level?: 1 | 2 | 3 | 4 | 5 | 6; id?: string; children?: MarkdownInline[] or MarkdownBlock[]; src?: string; alt?: string; title?: string; isChecked?: boolean; href?: string; isOrdered?: boolean; start?: number; isLoose?: boolean; items?: MarkdownItem[]; align?: MarkdownAlign[]
type MarkdownNode: head?: MarkdownInline[][]; rows?: MarkdownInline[][][]
type MarkdownParagraph: type: "paragraph"; children: MarkdownInline[]
type MarkdownQuote: type: "quote"; children: MarkdownBlock[]
type MarkdownText: type: "text"; text: string
```

Types of options that are written out above: BasicMarkdownProps, MarkdownOptions, MarkdownTable, RememberMarkdownOptions
