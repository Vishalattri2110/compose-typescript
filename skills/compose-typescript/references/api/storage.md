# compose-typescript/storage

## Functions, classes, and constants

```text
clearStoredState(): Promise<void>
storedMapOf(name: string): StoredMap<T>
storedStateOf(name: string, initial: T, options?): StoredState<T>
storedStateOf options: in?: "local" | "session"; oldKey?: string; schema?: StandardSchema<any, T> | ((stored: unknown) => T | undefined); version?: number; migrate?: (old: any, from: number) => T | undefined; expiresAfterMillis?: number
```

## Types

```text
type StoragePlace = "local" | "session"
type StoredMap: get(key: string): Promise<T | undefined>; set(key: string, value: T): Promise<void>; setAll(entries: Iterable<readonly [key: string, value: T]>): Promise<void>; delete(key: string): Promise<void>; keys(): Promise<string[]>; entries(): Promise<[key: string, value: T][]>
type StoredMap: clear(): Promise<void>
type StoredState: readonly isRestored: boolean; update(change: (value: T) => T): void; clear(): void
```

Types of options that are written out above: StoredStateOptions
