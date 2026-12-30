// @vitest-environment node
import { cp, mkdir, mkdtemp, readdir, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { build, type Plugin } from "vite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
// @ts-expect-error plain JS module
import { createEditorPackages, EDITOR_HELP, installedEditorPackages } from "../plugin/editor-packages.js";
import composeTs from "../plugin/index.js";

const FRAMEWORK = join(import.meta.dirname, "..");
const TEXT = JSON.stringify({ type: "document", version: 1, children: [
  { type: "heading", level: 1, children: [{ type: "text", text: "Saved title" }] }, { type: "paragraph", children: [{ type: "text", text: "Saved words", marks: [{ type: "bold" }, { type: "underline" }] }] },
  { type: "list", kind: "task", items: [{ type: "item", isChecked: true, children: [{ type: "paragraph", children: [{ type: "text", text: "Saved task" }] }] }] }, { type: "picture", src: "/dog.png", contentDescription: "A dog", width: 40, height: 30 },
] });
const shown = (from: string, name: string) => `import type { PageProps } from "compose-typescript"; import { readDocument } from "compose-typescript/editor"; import { ${name} } from "compose-typescript/${from}";
export const load = async () => ({ text: readDocument(${JSON.stringify(TEXT)}).document });
export default ({ data }: PageProps<typeof load>) => ${name}(data.text);`;
const written = (from: string, name: string) => `import type { PageProps } from "compose-typescript"; import { readDocument, rememberEditorState } from "compose-typescript/editor"; import { ${name} } from "compose-typescript/${from}";
export const load = async () => ({ text: readDocument(${JSON.stringify(TEXT)}).document });
const Page = ({ data }: PageProps<typeof load>) => { const state = rememberEditorState({ initial: data.text }); ${name}({ state, label: "Text", name: "body" }); }; export default Page;`;
const PAGES = {
  none: `import { TextArea } from "compose-typescript/ui"; export default () => TextArea({ label: "Text", value: "", onValueChange: () => {} });`,
  "shown-basic": shown("editor", "BasicEditorContent"), "shown-ui": shown("ui/editor", "EditorContent"), "shown-material": shown("material/editor", "EditorContent"),
  basic: written("editor", "BasicEditor"), ui: written("ui/editor", "Editor"), material: written("material/editor", "Editor"),
};
type Name = keyof typeof PAGES;
interface Chunk { name: string; code: string; modules: string[]; isFirst: boolean }
interface App { html: string; chunks: Chunk[]; server: string[] }

let folder: string;
const buildApp = async (name: Name, plugins: Plugin[] = []): Promise<App> => {
  const root = join(folder, plugins.length ? `${name}-other` : name);
  await mkdir(join(root, "src/pages"), { recursive: true });
  await cp(join(import.meta.dirname, "fixture/index.html"), join(root, "index.html"));
  await writeFile(join(root, "src/main.ts"), `import { createApp } from "compose-typescript"; export default createApp({ pages: import.meta.glob("./pages/*.ts"), site: { name: "Test" } });`);
  await writeFile(join(root, "src/pages/index.ts"), PAGES[name]);
  await mkdir(join(root, "node_modules"), { recursive: true });
  await symlink(FRAMEWORK, join(root, "node_modules/compose-typescript"));
  const chunks: Chunk[] = [];
  const server: string[] = [];
  const list: Plugin = {
    name: "list-chunks",
    generateBundle(_options, bundle) {
      const files = Object.values(bundle).filter((file) => file.type === "chunk");
      const modulesOf = (file: (typeof files)[number]) => Object.entries(file.modules).filter(([, { renderedLength }]) => renderedLength).map(([id]) => id.replaceAll("\\", "/"));
      if (this.environment.config.consumer !== "client") return void server.push(...files.flatMap(modulesOf));
      // What a page downloads before anybody does something: its own file, and all that these import directly.
      const first = new Set(files.filter((file) => file.isEntry || file.facadeModuleId?.endsWith("/pages/index.ts")).map((file) => file.fileName));
      for (const file of first) for (const other of files.find((one) => one.fileName === file)?.imports ?? []) first.add(other);
      chunks.push(...files.map((file) => ({ name: file.fileName, code: file.code, modules: modulesOf(file), isFirst: first.has(file.fileName) })));
    },
  };
  await build({ root, configFile: false, logLevel: "error", plugins: [composeTs(), ...plugins, list], build: { outDir: join(root, "dist"), emptyOutDir: true } });
  return { html: await readFile(join(root, "dist/index.html"), "utf8"), chunks, server };
};
const apps = {} as Record<Name, App>;
beforeAll(async () => {
  vi.stubEnv("NODE_ENV", "production");
  folder = await mkdtemp(join(await realpath(tmpdir()), "compose-typescript-editor-"));
  for (const name of Object.keys(PAGES) as Name[]) apps[name] = await buildApp(name);
}, 120_000);
afterAll(async () => {
  vi.unstubAllEnvs();
  await rm(folder, { recursive: true, force: true });
});
const ENGINE = /\/node_modules\/prosemirror-|\/src\/editor\/engine\//;
const EDITOR = /\/src\/(\w+\/)?editor\//;
const zipped = (chunks: Chunk[]) => chunks.reduce((sum, { code }) => sum + gzipSync(code).length, 0) / 1000;

describe("a build with an editor", () => {
  it("a page without one has nothing of it", () => {
    expect(apps.none.chunks.flatMap(({ modules }) => modules).filter((id) => EDITOR.test(id) || ENGINE.test(id))).toEqual([]);
  });
  it.each(["shown-basic", "shown-ui", "shown-material"] as const)("%s: a saved text is shown without a line of the engine, and is in the HTML", ((name: Name) => {
    const { html, chunks } = apps[name];
    expect(chunks.flatMap(({ modules }) => modules).filter((id) => ENGINE.test(id) || /\/editor\/(field|toolbar|state|html)\/|\/markdown\/parser\/(?!heading-ids)/.test(id))).toEqual([]);
    for (const { code } of chunks) expect(code).not.toMatch(/ProseMirror/);
    expect(html).toMatch(/<h1[^>]*id="saved-title"[^>]*>Saved title<\/h1>/);
    expect(html).toMatch(/<strong[^>]*><u[^>]*>(<span>)?Saved words/);
    expect(html).toContain("Saved task");
    expect(html).toMatch(/<img[^>]*src="\/dog\.png"[^>]*alt="A dog"[^>]*width="40"[^>]*height="30"/);
  }) as (name: string) => void);
  it.each(["basic", "ui", "material"] as const)("%s: the engine is a file of its own, the text can be read without it, and a server has none", ((name: Name) => {
    const { html, chunks, server } = apps[name];
    expect(chunks.filter(({ isFirst }) => isFirst).flatMap(({ modules }) => modules).filter((id) => ENGINE.test(id))).toEqual([]);
    expect(chunks.filter(({ isFirst }) => !isFirst).flatMap(({ modules }) => modules).some((id) => id.includes("prosemirror-view"))).toBe(true);
    expect(server.filter((id) => ENGINE.test(id))).toEqual([]);
    expect(html).toContain("Saved title");
    // For a browser that runs no scripts, the same text in a plain field.
    expect(html).toMatch(/<noscript><textarea[^>]*name="body"[^>]*>[^<]*# Saved title/);
    // Without scripts both are on the page, so they cannot have the same id.
    const ids = [...html.matchAll(/ id="([^"]+)"/g)].map(([, id]) => id);
    expect(ids).toEqual([...new Set(ids)]);
    // Writing Markdown is only for that field, which a browser never makes.
    expect(chunks.flatMap(({ modules }) => modules).filter((id) => id.endsWith("/to-markdown.ts"))).toEqual([]);
  }) as (name: string) => void);
  it("stays small", () => {
    const first = (name: Name) => zipped(apps[name].chunks.filter(({ isFirst }) => isFirst));
    const engine = zipped(apps.basic.chunks.filter(({ modules }) => modules.some((id) => ENGINE.test(id))));
    if (process.env.EDITOR_SIZES) process.stdout.write(`\nkB of gzip: ${JSON.stringify({ ...Object.fromEntries((Object.keys(PAGES) as Name[]).map((name) => [name, first(name)])), engine })}\n`);
    expect(engine).toBeLessThan(95);
    expect(first("basic")).toBeLessThan(36);
    expect(first("ui")).toBeLessThan(75);
  });
});

describe("an app that has not installed the engine", () => {
  /** What Vite does with an optional package that is not there. Here they are, so this hides them. */
  const withoutPackages = (): Plugin => ({
    name: "without-packages", enforce: "pre",
    resolveId: (id) => (id.startsWith("prosemirror-") ? `optional-peer-dep:${id}` : null),
  });
  it("can show a saved text", async () => {
    const { html, chunks } = await buildApp("shown-ui", [withoutPackages()]);
    expect(html).toContain("Saved words");
    expect(chunks.map(({ code }) => code).join("")).not.toContain("npm install");
  }, 60_000);
  it("cannot build an editor, and is told what to do", async () => {
    await expect(buildApp("ui", [withoutPackages()])).rejects.toThrow(EDITOR_HELP);
  }, 60_000);
});

describe("the packages of the engine", () => {
  const resolve = (found: { id: string } | null, id = "prosemirror-view", importer = "/x/compose-typescript/src/editor/engine/index.ts") =>
    createEditorPackages("/x/compose-typescript/").resolveId.call({ resolve: async () => found }, id, importer, {}) as Promise<unknown>;
  it("are named in one sentence with the command when one is missing", async () => {
    await expect(resolve(null)).rejects.toThrow(EDITOR_HELP);
    await expect(resolve({ id: "optional-peer-dep:__vite-optional-peer-dep:prosemirror-view:compose-typescript" })).rejects.toThrow(/npm install prosemirror-commands .*prosemirror-view$/);
    expect(await resolve({ id: "/x/node_modules/prosemirror-view/dist/index.js" })).toEqual({ id: "/x/node_modules/prosemirror-view/dist/index.js" });
    expect(await resolve(null, "other")).toBeNull();
    expect(await resolve(null, "prosemirror-view", "/app/src/own-editor.ts")).toBeNull();
  });
  it("are those of package.json, all optional", async () => {
    const { peerDependencies, peerDependenciesMeta, devDependencies } = JSON.parse(await readFile(join(FRAMEWORK, "package.json"), "utf8"));
    const names = Object.keys(peerDependencies).filter((name) => name.startsWith("prosemirror-"));
    expect(EDITOR_HELP.split("npm install ")[1].split(" ").sort()).toEqual(names.sort());
    for (const name of names) expect([peerDependenciesMeta[name]?.optional, name in devDependencies]).toEqual([true, true]);
    // And no other one is imported.
    const files = (await readdir(join(FRAMEWORK, "src/editor"), { recursive: true })).filter((file) => file.endsWith(".ts"));
    const imported = new Set((await Promise.all(files.map((file) => readFile(join(FRAMEWORK, "src/editor", file), "utf8")))).flatMap((code) => [...code.matchAll(/from "(prosemirror-[\w-]+)"/g)].map(([, name]) => name)));
    expect([...imported].sort()).toEqual(names.sort());
  });
  it("are made ready by the dev server when the app has them", async () => {
    const dir = await mkdtemp(join(tmpdir(), "compose-typescript-packages-"));
    expect(installedEditorPackages(dir)).toEqual([]);
    await writeFile(join(dir, "package.json"), JSON.stringify({ dependencies: Object.fromEntries(EDITOR_HELP.split("npm install ")[1].split(" ").map((name: string) => [name, "1"])) }));
    expect(installedEditorPackages(dir)).toHaveLength(9);
    await rm(dir, { recursive: true });
  });
  it("do not appear in the types that apps see", async () => {
    const seen = new Set<string>(["src/editor/index.ts", "src/ui/editor/index.ts", "src/material/editor/index.ts"]);
    for (const file of seen) {
      const code = await readFile(join(FRAMEWORK, file), "utf8");
      expect(code, file).not.toMatch(/from "prosemirror/);
      for (const [, path] of code.matchAll(/(?:from) "(\.[^"]+)"/g)) { const next = join(file, "..", path); if (EDITOR.test(`/${next}`)) seen.add(next); }
    }
    expect(seen.size).toBeGreaterThan(20);
  });
});
