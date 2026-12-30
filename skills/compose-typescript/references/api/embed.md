# compose-typescript/embed

## Composables

```text
Slot(props?: { name?: string }, placeholder?: Content)
```

## Functions, classes, and constants

```text
defineComposableElement(tag: string, options, content: (element: ComposableElement<P, E>) => void)
defineComposableElement options: properties?: P; events?: E; formField?: boolean; theme?: AppTheme<any>; themes?: AppTheme<any>[]; globalStyles?: GlobalStyles
renderIsolated(container: Element, content: Content, style?: { theme?: AppTheme<any>; themes?: AppTheme<any>[]; globalStyles?: GlobalStyles }): Composition
```

## Types

```text
type ComposableElement = HTMLElement & P & { /** Tells the page. It listens with addEventListener(), and what comes with it is in `detail`. false when a listener called preventDefault(). */ emit<N extends keyof E & string>(name: N, ...detail: E[N] extends void ? [] : [detail: E[N]]): boolean; /** For a form field, like the …
type SlotProps: name?: string
```

Types of options that are written out above: ComposableElementOptions
