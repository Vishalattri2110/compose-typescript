/** Everything that is looked for besides errors, loops, and runs for nothing. Fetched once the page is there. */
import { appPlaces } from "./app-places.ts";
import type { FindingStore } from "./finding-store.ts";
import { watchGrowingState } from "./growing-state.ts";
import { watchHighReads } from "./high-reads.ts";
import { watchMemory } from "./memory.ts";
import { watchMissingKeys } from "./missing-keys.ts";
import { watchPage } from "./page-audit.ts";
import type { StartedWorkWatch } from "./started-work.ts";

/** Returns a function that forgets what was found, for an edit. */
export const lookForMore = (findings: FindingStore, work: StartedWorkWatch): (() => void) => {
  const watches = [watchHighReads(findings), watchMissingKeys(findings), watchGrowingState(findings), watchMemory(findings, work), watchPage(findings)];
  return () => {
    appPlaces.forget();
    for (const { forget } of watches) forget();
  };
};
