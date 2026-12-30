# compose-typescript/material/editor

## Composables

```text
Editor(props)
Editor props: label: string; hiddenLabel?: boolean; toolbar?: readonly EditorToolbarItem[] | Content | false; maxLength?: number; showCounter?: boolean; counterLabel?: (used: number, max: number) => string; minRows?: number; maxRows?: number; modifiers?: EditorModifiers; modifier?
Editor props: features?: EditorFeatures; shortcuts?: boolean; pictures?: EditorPictures; remotePictures?: boolean; schemes?: readonly string[]; limits?: EditorLimits; labels?: EditorLabels; name?: string; placeholder?: string; required?: boolean; enabled?: boolean; readOnly?: boolean
Editor props: autofocus?: boolean; onFocus?: () => void; onBlur?: () => void; onKeyEvent?: (event: KeyboardEvent) => boolean | void; state?: EditorState; value?: string; onValueChange?: (value: string) => void; color?: "error" | "info" | "primary" | "secondary" | "success" | "warning"; shape?
Editor props: textStyle?; contentPadding?; colors?: { border?, container?, content?, error?, focused?, helperText?, label?, toolbar? }; parts?: { button?, counter?, field?, helperText?, label?, text?, toolbar? }; error?: string | null; helperText?: string; animationSpec?
EditorBlockType(p?: { modifier? })
EditorButton(command: EditorCommand, p?: { icon?: Content; modifier? })
EditorContent(document: { type: "document"; version: 1; children: EditorBlock[] }, options?)
EditorContent options: labels?: MarkdownLabels; components?: MarkdownComponents; highlight?: (code: string, language: string | undefined) => void; schemes?: readonly string[]; headingLevel?: 1 | 2 | 3 | 4 | 5 | 6; modifier?; headingVariants?: readonly TypographyVariant[]; shape?; textStyle?
EditorContent options: contentPadding?; colors?: { border?, code?, content?, heading?, link?, quote? }; parts?: { checkbox?, code?, codeSpan?, divider?, heading?, html?, image?, item?, link?, list?, paragraph?, quote?, table? }; idPrefix?: string
EditorToolbar(p?: { items?: readonly EditorToolbarItem[]; modifier? }, content?: Content)
```

## Types

```text
type EditorButtonProps: icon?: Content; modifier?
type EditorColors = "container" | "content" | "border" | "focused" | "label" | "error" | "helperText" | "toolbar"
type EditorDefaults: color?: "error" | "info" | "primary" | "secondary" | "success" | "warning"; shape?; textStyle?; contentPadding?; colors?: { border?, container?, content?, error?, focused?, helperText?, label?, toolbar? }
type EditorDefaults: parts?: { button?, counter?, field?, helperText?, label?, text?, toolbar? }
type EditorParts = "field" | "toolbar" | "button" | "text" | "label" | "helperText" | "counter"
type EditorToolbarProps: items?: readonly EditorToolbarItem[]; modifier?
```

Types of options that are written out above: EditorContentProps, EditorProps
