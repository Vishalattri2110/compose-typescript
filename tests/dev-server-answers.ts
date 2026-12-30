/** The dev server, as far as the tools in the page ask it: every line of a test is a line of the app. */
import { vi } from "vitest";

/** A computer that is busy takes longer, and gets the same result. */
export const PATIENCE = { timeout: 20_000, interval: 10 };

export const answerLikeDevServer = ({ origin = () => "app" }: { origin?: () => string } = {}) => {
  const place = { file: "/app/src/page.ts", line: 7, column: 3, name: "src/page.ts:7:3", text: "" };
  return vi.spyOn(globalThis, "fetch").mockImplementation(((_url: unknown, init?: RequestInit) => {
    const { calls = [], stacks = [], definitions = [], locals = [] } = JSON.parse(String(init?.body ?? "{}")) as Record<string, string[]>;
    return Promise.resolve({
      ok: true,
      json: () => Promise.resolve({
        // Whatever file is asked for, it is there.
        files: new Proxy({}, { get: (_all, key) => (typeof key === "string" ? { file: place.file, name: "src/page.ts", origin: origin() } : undefined) }),
        calls: calls.map(() => ({ place, variable: "total" })), definitions: definitions.map(() => place), locals: locals.map(() => null),
        stacks: stacks.map((stack) => (stack.includes(".test.ts") ? place : null)),
      }),
    } as Response);
  }) as typeof fetch);
};
