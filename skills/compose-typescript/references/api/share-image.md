# compose-typescript/share-image

## Functions, classes, and constants

```text
CannotDraw = class (what: string)
renderShareImage(content: Content, options?): Promise<Uint8Array<ArrayBufferLike>>
renderShareImage options: style?: ThemeOrStyle; width?: number; height?: number; mode?: "light" | "dark"; language?: string; fonts?: readonly ShareFont[]; readFile?: (address: string) => Uint8Array | Promise<Uint8Array>
shareCard(content: (props: PageProps<L>) => void, options?): ShareCard
shareCard options: style?: ThemeOrStyle; width?: number; height?: number; mode?: "light" | "dark"; fonts?: readonly ShareFont[]
```

## Types

```text
type ShareCard: readonly width: number; readonly height: number; draw(props: PageProps<any>, given: { style: PageStyle; readFile: (address: string) => Promise<Uint8Array> }): Promise<Uint8Array>
type ShareFont: family: string; data: Uint8Array | string; weight?: number | string; style?: "normal" | "italic"; unicodeRange?: string
```

Types of options that are written out above: ShareCardOptions, ShareImageOptions
