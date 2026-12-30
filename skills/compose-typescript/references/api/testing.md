# compose-typescript/testing

## Functions, classes, and constants

```text
countRuns(action: () => unknown): Promise<RunCount>
createManualFrameClock(frameMillis?: number): ManualFrameClock
expectNoLeaks(content: Content, options?: { url?: string; times?: number; use?: (screen: TestScreen) => unknown }): Promise<void>
expectRuns(action: () => unknown, expected: Record<string, ExpectedRuns>): Promise<void>
renderWithRouter(content: Content, options?: { url?: string; i18n?: I18nConfig }): TestScreen
setFrameClock(next: FrameClock | null)
```

## Types

```text
type ExpectedRuns = number | { atMost: number }
type FrameClock: requestFrame(callback: (time: number) => void): () => void
type LeakOptions: url?: string; times?: number; use?: (screen: TestScreen) => unknown
type ManualFrameClock: advanceBy(millis: number): void; readonly isActive: boolean
type RunCount: total: number; byName: [name: string, runs: number][]
type TestScreen: container: HTMLElement; router: Router; dispose(): void
```
