import { afterEach, expect, it, vi } from "vitest";
import { createApiForm } from "../src/dev/network/api-form.ts";

afterEach(() => vi.unstubAllGlobals());

it("the form of the developer panel keeps the slashes of [...path], and only those", async () => {
  const ask = vi.fn(async (_url: string, _init?: RequestInit) => new Response("{}"));
  vi.stubGlobal("fetch", ask);
  const form = createApiForm({ apiRoutes: async () => [{ pattern: "/api/[shop]/files/[...path]", file: "src/api/[shop]/files/[...path].ts", methods: ["GET"] }] } as never);
  document.body.replaceChildren(form.element);
  form.update();
  await vi.waitFor(() => expect(document.querySelector("[aria-label='[...path]']")).not.toBeNull());
  document.querySelector<HTMLInputElement>("[aria-label='[shop]']")!.value = "a/b";
  document.querySelector<HTMLInputElement>("[aria-label='[...path]']")!.value = "/2026/a b?.txt";
  document.querySelector("form")!.dispatchEvent(new Event("submit", { cancelable: true }));
  await vi.waitFor(() => expect(ask).toHaveBeenCalled());
  expect(ask.mock.calls[0][0]).toBe("/api/a%2Fb/files/2026/a%20b%3F.txt");
});
