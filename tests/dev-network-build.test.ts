// @vitest-environment node
import { cp, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Plugin } from "vite";
import { describe, expect, it } from "vitest";
import { buildFixture, fixture } from "./build-support.ts";

const PAGE = `import { Column, type PageProps } from "compose-typescript";
import { bearerToken, createEventStream, createHttpClient, createRealtimeClient } from "compose-typescript/network";
import { Button, Text } from "compose-typescript/ui";
const http = createHttpClient({ baseUrl: "/api", interceptors: [bearerToken({ token: () => "t" })] });
const socket = createRealtimeClient({ url: "/ws" });
const stream = createEventStream({ url: "/events" });
export const load = () => ({ text: "the-page-with-requests" });
const NetPage = ({ data }: PageProps<typeof load>) => {
  Column({}, () => Text(data.text));
  Button({ onClick: () => { void http.get("/a", { cache: { ttlMillis: 1 } }); void http.post("/a", 1); socket.connect(); socket.send({ type: "a" }); stream.connect(); } }, () => Text("Ask"));
};
export default NetPage;
`;

describe("a build", () => {
  it("has nothing of the tab Network and its hooks, on neither side", async () => {
    const root = await mkdtemp(join(import.meta.dirname, "fixture/.network-build-"));
    /** Files of the tools, and those that only pass on to them. */
    const kept: string[] = [];
    const watch: Plugin = {
      name: "watch",
      generateBundle(_options, bundle) {
        for (const chunk of Object.values(bundle)) {
          if (chunk.type !== "chunk") continue;
          for (const [id, { renderedLength }] of Object.entries(chunk.modules)) if (renderedLength && /\/src\/dev\/|network-observer|load-observer/.test(id)) kept.push(id);
        }
      },
    };
    try {
      await cp(fixture("split"), root, { recursive: true, filter: (file) => !file.includes("node_modules") });
      await writeFile(join(root, "src/pages/net.ts"), PAGE);
      const site = await buildFixture(root, { devPanel: true }, { plugins: [watch] });
      try {
        const names = (await readdir(site.dir, { recursive: true, withFileTypes: true })).filter((entry) => entry.isFile());
        const texts = await Promise.all(names.map((entry) => readFile(join(entry.parentPath, entry.name), "utf8")));
        const all = texts.join("\n");
        expect(all).toContain("the-page-with-requests");
        expect(all).toContain("The server took too long to answer.");
        expect(kept).toEqual([]);
        expect(all).not.toMatch(/pretend|\[covered\]|Symbol\("call"\)|isPretended|dropped/i);
      } finally {
        await site.dispose();
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }, 60_000);
});
