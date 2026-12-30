# compose-typescript/material/markdown

## Composables

```text
Markdown(document: { type: "document"; children: MarkdownBlock[]; limited?: MarkdownLimit[] }, props?)
Markdown props: labels?: MarkdownLabels; components?: MarkdownComponents; highlight?: (code: string, language: string | undefined) => void; schemes?: readonly string[]; headingLevel?: 1 | 2 | 3 | 4 | 5 | 6; modifier?; headingVariants?: readonly TypographyVariant[]; shape?; textStyle?
Markdown props: contentPadding?; colors?: { border?, code?, content?, heading?, link?, quote? }; parts?: { checkbox?, code?, codeSpan?, divider?, heading?, html?, image?, item?, link?, list?, paragraph?, quote?, table? }
```

## Types

```text
type MarkdownColors = "content" | "heading" | "link" | "quote" | "border" | "code"
type MarkdownDefaults: headingVariants?: readonly TypographyVariant[]; shape?; textStyle?; contentPadding?; colors?: { border?, code?, content?, heading?, link?, quote? }; parts?: { checkbox?, code?, codeSpan?, divider?, heading?, html?, image?, item?, link?, list?, paragraph?, quote?, table? }
type MarkdownLabels: code?: string; copy?: string; copied?: string
type MarkdownParts = "heading" | "paragraph" | "quote" | "list" | "item" | "checkbox" | "code" | "codeSpan" | "table" | "divider" | "html" | "link" | "image"
```

Types of options that are written out above: MarkdownProps
