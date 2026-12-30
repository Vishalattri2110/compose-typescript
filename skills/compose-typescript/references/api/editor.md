# compose-typescript/editor

## Composables

```text
BasicEditor(p)
BasicEditor p: field?: Field | FieldIds; label?: string; invalid?: boolean; modifiers?: EditorModifiers; textModifier?: ModifierChain; modifier?; features?: EditorFeatures; shortcuts?: boolean; pictures?: EditorPictures; remotePictures?: boolean; schemes?: readonly string[]; limits?: EditorLimits
BasicEditor p: labels?: EditorLabels; name?: string; placeholder?: string; required?: boolean; enabled?: boolean; readOnly?: boolean; autofocus?: boolean; onFocus?: () => void; onBlur?: () => void; onKeyEvent?: (event: KeyboardEvent) => boolean | void; state?: EditorState; value?: string
BasicEditor p: onValueChange?: (value: string) => void
BasicEditorContent(document: { type: "document"; version: 1; children: EditorBlock[] }, options?)
BasicEditorContent options: idPrefix?: string; modifiers?: MarkdownModifiers; components?: MarkdownComponents; highlight?: (code: string, language: string | undefined) => void; schemes?: readonly string[]; headingLevel?: 1 | 2 | 3 | 4 | 5 | 6; modifier?
BasicToolbar(p: { label: string; modifier? }, content: Content)
```

## Composables that return a value

```text
rememberEditorContent(document: { type: "document"; version: 1; children: EditorBlock[] }, idPrefix?: string): MarkdownDocument
rememberEditorLinkForm(state: EditorState, schemes?: readonly string[]): EditorLinkForm
rememberEditorPictureForm(state: EditorState): EditorPictureForm
rememberEditorState(options?: { initial?: EditorDocument; saveable?: boolean }): EditorState
rememberEditorText(options): EditorState
rememberEditorText options: state?: EditorState; value?: string; onValueChange?: (value: string) => void; schemes?: readonly string[]; limits?: EditorLimits
rememberEditorWords(labels?: EditorLabels): EditorWords
```

## Functions, classes, and constants

```text
DEFAULT_EDITOR_TOOLBAR: readonly EditorToolbarItem[]
EDITOR_PICTURE_TYPES: "image/png,image/jpeg,image/webp,image/gif,image/avif"
EditorRules.length(options: { min?: number; max?: number }, message: FormMessage): Rule<string>
EditorState = class (document?: { type: "document"; version: 1; children: EditorBlock[] })
EditorState: document, isEmpty, length, hasFocus, isReady, isUploading, dialog, link, picture
EditorState.isActive(command: EditorCommand): boolean
EditorState.canRun(command: EditorCommand): boolean
EditorState.run(command: EditorCommand): boolean
EditorState.replace(document: { type: "document"; version: 1; children: EditorBlock[] })
EditorState.open(document: { type: "document"; version: 1; children: EditorBlock[] })
EditorState.insert(document: { type: "document"; version: 1; children: EditorBlock[] })
EditorState.focus()
EditorState.openDialog(dialog: "link" | "picture")
EditorState.closeDialog()
EditorState.setLink(href: string | null, text?: string)
EditorState.describePicture(contentDescription: string)
EditorState.addPictures(files: Iterable<File>)
EditorState.dispose()
LocalEditor: madeAt, isStatic, current
LocalEditor.provides(value): ProvidedValue
LocalEditor.provides value: state: EditorState; words: EditorWords; features: EditorFeatures; isEditable: boolean; pickPictures: (() => void) | undefined
addressFromInput(input: string, schemes?: readonly string[]): string | null
documentFromField(value: string, options?: { schemes?: readonly string[]; maxLength?: number; maxDepth?: number; maxNodes?: number }): EditorDocument
documentFromHtml(html: string | ParentNode, options?): EditorDocument
documentFromHtml options: remotePictures?: boolean; schemes?: readonly string[]; maxLength?: number; maxDepth?: number; maxNodes?: number
documentFromMarkdown(markdown: string | MarkdownDocument, options?: { schemes?: readonly string[]; maxLength?: number; maxDepth?: number; maxNodes?: number }): EditorDocument
documentFromText(text: string): EditorDocument
documentLength(options: { type: "document"; version: 1; children: EditorBlock[] }): number
documentToMarkdown(options: { type: "document"; version: 1; children: EditorBlock[] }): string
documentToText(options: { type: "document"; version: 1; children: EditorBlock[] }): string
editorKeysOf(command: EditorToolbarItem): string | undefined
editorToolbarItems(items: readonly EditorToolbarItem[], options: { features: EditorFeatures; pickPictures: (() => void) | undefined }): EditorToolbarItem[]
isEditorCommandOffered(command: EditorToolbarItem, features: EditorFeatures): boolean
preloadEditor(): Promise<void>
readDocument(saved: unknown, options?: { schemes?: readonly string[]; maxLength?: number; maxDepth?: number; maxNodes?: number }): ReadDocument
writeDocument(options: { type: "document"; version: 1; children: EditorBlock[] }): string
```

## Types

```text
type BasicToolbarProps: label: string; modifier?
type DocumentProblem = "unreadable" | "version" | "unknown" | "address" | "length" | "depth" | "nodes"
type EditorAlign = "start" | "center" | "end" | null
type EditorBehavior: features?: EditorFeatures; shortcuts?: boolean; pictures?: EditorPictures; remotePictures?: boolean; schemes?: readonly string[]; limits?: EditorLimits; labels?: EditorLabels; name?: string; placeholder?: string; required?: boolean; enabled?: boolean; readOnly?: boolean
type EditorBehavior: autofocus?: boolean; onFocus?: () => void; onBlur?: () => void; onKeyEvent?: (event: KeyboardEvent) => boolean | void; state?: EditorState; value?: string; onValueChange?: (value: string) => void
type EditorBlock: type: "code" or "divider" or "heading" or "list" or "paragraph" or "picture" or "quote" or "table"; text?: string; language?: string; level?: 1 | 2 | 3 | 4 | 5 | 6; children?: EditorInline[] or EditorBlock[]; kind?: "bullet" | "number" | "task"; start?: number; items?: EditorItem[]
type EditorBlock: src?: string; contentDescription?: string; width?: number; height?: number; align?: EditorAlign[]; rows?: EditorInline[][][]
type EditorCode: type: "code"; text: string; language?: string
type EditorCommand = | EditorMarkName | "link" | "paragraph" | EditorHeadingCommand | "quote" | "bulletList" | "numberedList" | "taskList" | "codeBlock" | "divider" | "picture" | "indent" | "outdent" | "clear" | "undo" | "redo"
type EditorDialogForm: isOpen: boolean; dismiss: () => void
type EditorDivider: type: "divider"
type EditorDocument: type: "document"; version: 1; children: EditorBlock[]
type EditorFeature = keyof EditorFeatures
type EditorFeatures: heading?: boolean | readonly EditorHeadingLevel[]
type EditorHeading: type: "heading"; level: 1 | 2 | 3 | 4 | 5 | 6; children: EditorInline[]
type EditorHeadingCommand = `heading${EditorHeadingLevel}`
type EditorHeadingLevel = 1 | 2 | 3 | 4 | 5 | 6
type EditorInline: type: "lineBreak" or "text"; text?: string; marks?: EditorMark[]
type EditorItem: type: "item"; children: EditorBlock[]; isChecked?: boolean
type EditorLabels = Partial<EditorWords>
type EditorLimits: maxLength?: number; maxDepth?: number; maxNodes?: number
type EditorLineBreak: type: "lineBreak"
type EditorLink: type: "link"; href: string; title?: string
type EditorLinkForm: address: string; onAddressChange: (address: string) => void; text: string; onTextChange: (text: string) => void; isWrong: boolean; hasLink: boolean; apply: () => void; remove: () => void; isOpen: boolean; dismiss: () => void
type EditorLinkInfo: href: string; text: string; title?: string
type EditorList: type: "list"; kind: "bullet" | "number" | "task"; items: EditorItem[]; start?: number
type EditorListKind = "bullet" | "number" | "task"
type EditorMark: type: "link" or "bold" | "code" | "italic" | "strike" | "underline"; href?: string; title?: string
type EditorMarkName = "bold" | "italic" | "underline" | "strike" | "code"
type EditorModifiers: paragraph?: ModifierChain; heading?: ModifierChain | ((level: EditorHeadingLevel) => ModifierChain); quote?: ModifierChain; list?: ModifierChain | ((kind: EditorListKind) => ModifierChain); item?: ModifierChain; task?: ModifierChain; checkbox?: ModifierChain
type EditorModifiers: code?: ModifierChain; codeSpan?: ModifierChain; divider?: ModifierChain; link?: ModifierChain; picture?: ModifierChain; image?: ModifierChain; pictureStatus?: ModifierChain; pictureButton?: ModifierChain; tableFrame?: ModifierChain; table?: ModifierChain
type EditorModifiers: headCell?: ModifierChain; cell?: ModifierChain
type EditorParagraph: type: "paragraph"; children: EditorInline[]
type EditorPicture: type: "picture"; src: string; contentDescription: string; width?: number; height?: number
type EditorPictureAddress: src: string; width?: number; height?: number
type EditorPictureForm: src: string; description: string; onDescriptionChange: (description: string) => void; apply: () => void; isOpen: boolean; dismiss: () => void
type EditorPictureInfo: src: string; contentDescription: string; isUploading: boolean
type EditorPictures: uploads: UploadManager<R>; address: (result: R) => string | EditorPictureAddress; prepare?: (file: File, options: { signal: AbortSignal }) => Promise<EditorPreparedPicture>; accept?: string; maxBytes?: number
type EditorPreparedPicture: file: File; after?: { width: number; height: number }
type EditorQuote: type: "quote"; children: EditorBlock[]
type EditorSimpleMark: type: "bold" | "code" | "italic" | "strike" | "underline"
type EditorTable: type: "table"; align: EditorAlign[]; rows: EditorInline[][][]
type EditorText: type: "text"; text: string; marks?: EditorMark[]
type EditorTextProps: state?: EditorState; value?: string; onValueChange?: (value: string) => void
type EditorToolbarItem = EditorCommand | "blockType" | "|"
type EditorWords: toolbar: string; blockType: string; on: (name: string) => string; off: (name: string) => string; linkAdded: string; linkRemoved: string; linkDialog: string; linkAddress: string; linkText: string; linkWrong: string; removeLink: string; pictureDialog: string
type EditorWords: pictureDescription: string; pictureHelp: string; describePicture: string; pictureAdded: string; pictureFailed: string; pictureRefused: (names: string) => string; uploading: (percent: number) => string; tryAgain: string; removePicture: string; done: string; notDone: string
type EditorWords: apply: string; cancel: string; leaveHint: string; notLoaded: string
type ReadDocument: document: EditorDocument; problems: DocumentProblem[]
type ReadDocumentOptions: schemes?: readonly string[]; maxLength?: number; maxDepth?: number; maxNodes?: number
type RememberEditorStateOptions: initial?: EditorDocument; saveable?: boolean
```

Types of options that are written out above: BasicEditorContentProps, BasicEditorProps, EditorContext, ReadHtmlOptions
