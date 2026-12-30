# compose-typescript/passkeys

## Functions, classes, and constants

```text
PasskeyError = class (kind: "cancelled" | "exists" | "network" | "refused" | "unsupported", options?: ErrorOptions)
PasskeyError: kind
addPasskey(address: string): Promise<{ id: string; }>
canUsePasskeys(): Promise<boolean>
signInWithPasskey(address: string, options?: { fromSuggestions?: boolean; signal?: AbortSignal }): Promise<void>
```

## Types

```text
type PasskeyErrorKind = "cancelled" | "exists" | "unsupported" | "refused" | "network"
type SignInOptions: fromSuggestions?: boolean; signal?: AbortSignal
```
