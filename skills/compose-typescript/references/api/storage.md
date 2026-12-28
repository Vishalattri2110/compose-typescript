# compose-typescript/storage

## Functions, classes, and constants

```text
clearStoredState()
storedStateOf(name: string, initial: T, options?): StoredState<T>
storedStateOf options: in?: "local" | "session"; schema?: StandardSchema<any, T> | ((stored: unknown) => T | undefined); version?: number; migrate?: (old: any, from: number) => T | undefined; expiresAfterMs?: number
```

## Types

```text
type StoragePlace = "local" | "session"
type StoredState: readonly isRestored: boolean; update(change: (value: T) => T): void; clear(): void
```

Types of options that are written out above: StoredStateOptions
