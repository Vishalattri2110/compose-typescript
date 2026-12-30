# compose-typescript/ui/editor

## Composables

```text
Editor(props)
Editor props: label: string; hideLabel?: boolean; supportingText?: string; error?: string | null; labels?: EditorBehavior["labels"]; toolbar?: readonly EditorToolbarItem[] | Content | false; maxLength?: number; showCounter?: boolean; counterLabel?: (used: number, max: number) => string
Editor props: minRows?: number; maxRows?: number; modifiers?: EditorModifiers; modifier?; state?: EditorState; value?: string; onValueChange?: (value: string) => void; features?: EditorFeatures; shortcuts?: boolean; pictures?: EditorPictures; remotePictures?: boolean; schemes?: readonly string[]
Editor props: limits?: EditorLimits; name?: string; placeholder?: string; required?: boolean; enabled?: boolean; readOnly?: boolean; autofocus?: boolean; onFocus?: () => void; onBlur?: () => void; onKeyEvent?: (event: KeyboardEvent) => boolean | void; shape?; textStyle?; contentPadding?
Editor props: colors?: { border?, container?, content?, error?, icon?, label?, message?, toolbar? }; parts?: { button?, counter?, field?, label?, message?, text?, toolbar? }; animationSpec?
EditorBlockType(p?: { modifier? })
EditorButton(command: EditorCommand, p?: { icon?: Content; modifier? })
EditorContent(document: { type: "document"; version: 1; children: EditorBlock[] }, options?)
EditorContent options: labels?: MarkdownLabels; components?: MarkdownComponents; highlight?: (code: string, language: string | undefined) => void; schemes?: readonly string[]; headingLevel?: 1 | 2 | 3 | 4 | 5 | 6; modifier?; shape?; textStyle?; contentPadding?
EditorContent options: colors?: { border?, code?, content?, heading?, link?, quote? }; parts?: { checkbox?, code?, codeSpan?, divider?, heading?, html?, image?, item?, link?, list?, paragraph?, quote?, table? }; idPrefix?: string
EditorToolbar(p?: { items?: readonly EditorToolbarItem[]; modifier? }, content?: Content)
```

## Types

```text
type EditorButtonProps: icon?: Content; modifier?
type EditorColors = FieldColors | "toolbar"
type EditorParts = "field" | "toolbar" | "button" | "text" | "label" | "message" | "counter"
type EditorToolbarProps: items?: readonly EditorToolbarItem[]; modifier?
```

Types of options that are written out above: EditorContentProps, EditorLook, EditorProps
