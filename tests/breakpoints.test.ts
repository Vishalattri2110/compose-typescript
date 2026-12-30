// @vitest-environment node
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createServer, type ViteDevServer } from "vite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
// @ts-expect-error plain JS module
import { mapPlace } from "../plugin/error-place.js";
import composeTs from "../plugin/index.js";
import { fixture } from "./build-support.ts";

/** An editor sets a breakpoint where the source map says. The plugin rewrites every composable, so the map has to follow. */
describe("the source maps of the dev server", { timeout: 60_000 }, () => {
  let server: ViteDevServer;
  beforeAll(async () => {
    vi.stubEnv("VITEST", undefined);
    server = await createServer({ root: fixture("split"), configFile: false, logLevel: "silent", plugins: [composeTs()], server: { middlewareMode: true, ws: false }, optimizeDeps: { noDiscovery: true } });
  }, 30_000);
  afterAll(async () => {
    await server?.close();
    vi.unstubAllEnvs();
  });

  /** For each line of the source with one of the texts: the line that its code leads back to. */
  const linesOf = async (environment: "client" | "ssr", file: string, texts: string[]) => {
    const source = (await readFile(join(fixture("split"), file), "utf8")).split("\n");
    const { code, map } = (await server.environments[environment].transformRequest(`/${file}`))!;
    const sent = code.split("\n");
    return texts.map((text) => {
      const line = sent.findIndex((one) => one.includes(text)) + 1;
      const place = mapPlace(map, code, { file, line, column: sent[line - 1].indexOf(text) + 1 }) as { line: number } | null;
      return { text, found: place?.line, wanted: source.findIndex((one) => one.includes(text)) + 1 };
    });
  };

  it("lead from a composable, its content, and load() to the line that was written", async () => {
    const texts = ['"7px"', "one-moment"];
    for (const { text, found, wanted } of await linesOf("client", "src/pages/slow.ts", texts)) expect(found, `${text} in the browser`).toBe(wanted);
    for (const { text, found, wanted } of await linesOf("ssr", "src/pages/slow.ts", [...texts, 'searchParams.get("how")', "password of the database"])) {
      expect(found, `${text} on the server`).toBe(wanted);
    }
  });
});
