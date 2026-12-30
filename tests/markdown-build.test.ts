// @vitest-environment node
import { cp, mkdir, mkdtemp, readdir, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { build, type Plugin } from "vite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import composeTs from "../plugin/index.js";

const FRAMEWORK = join(import.meta.dirname, "..");
const TEXT = "# Title\\n\\nSome **bold** text with [a link](/about), &copy; and &HilbertSpace;.\\n\\n- [x] done\\n\\n|a|\\n|-|\\n|b|";
const loaded = (from: string, name: string) => `import type { PageProps } from "compose-typescript"; import { allEntities, parseMarkdown } from "compose-typescript/markdown"; import { ${name} } from "compose-typescript/${from}";
export const load = async () => ({ article: parseMarkdown("${TEXT}", { entities: allEntities }) });
export default ({ data }: PageProps<typeof load>) => ${name}(data.article, { headingLevel: 2 });`;
const PAGES = {
  none: `import { Element } from "compose-typescript"; export default () => Element("h1", { text: "Page" });`,
  loaded: loaded("markdown", "BasicMarkdown"), ui: loaded("ui/markdown", "Markdown"), material: loaded("material/markdown", "Markdown"),
  growing: `import { BasicMarkdown, rememberMarkdown } from "compose-typescript/markdown"; import { mutableStateOf, remember } from "compose-typescript";
const Page = () => { const text = remember(() => mutableStateOf("${TEXT}")); BasicMarkdown(rememberMarkdown(text.value, { isGrowing: true })); }; export default Page;`,
  complete: `import { allEntities, BasicMarkdown, rememberMarkdown } from "compose-typescript/markdown";
const Page = () => BasicMarkdown(rememberMarkdown("${TEXT}", { entities: allEntities })); export default Page;`,
};
type Name = keyof typeof PAGES;
interface App {
  html: string;
  code: string;
  modules: string[];
}

let folder: string;
const buildApp = async (name: Name): Promise<App> => {
  const root = join(folder, name);
  await mkdir(join(root, "src/pages"), { recursive: true });
  await cp(join(import.meta.dirname, "fixture/index.html"), join(root, "index.html"));
  await writeFile(join(root, "src/main.ts"), `import { createApp } from "compose-typescript"; export default createApp({ pages: import.meta.glob("./pages/*.ts"), site: { name: "Test" } });`);
  await writeFile(join(root, "src/pages/index.ts"), PAGES[name]);
  // Linked, the way apps use the framework.
  await mkdir(join(root, "node_modules"), { recursive: true });
  await symlink(FRAMEWORK, join(root, "node_modules/compose-typescript"));
  const modules: string[] = [];
  const listModules: Plugin = {
    name: "list-modules",
    generateBundle(_options, bundle) {
      if (this.environment.config.consumer !== "client") return;
      for (const file of Object.values(bundle)) {
        if (file.type === "chunk") modules.push(...Object.entries(file.modules).filter(([, { renderedLength }]) => renderedLength).map(([id]) => id.replaceAll("\\", "/").split("/src/").pop()!));
      }
    },
  };
  await build({ root, configFile: false, logLevel: "error", plugins: [composeTs(), listModules], build: { outDir: join(root, "dist"), emptyOutDir: true } });
  const assets = join(root, "dist/assets");
  const files = (await readdir(assets)).filter((file) => file.endsWith(".js"));
  return { html: await readFile(join(root, "dist/index.html"), "utf8"), code: (await Promise.all(files.map((file) => readFile(join(assets, file), "utf8")))).join("\n"), modules };
};

const apps = {} as Record<Name, App>;
beforeAll(async () => {
  vi.stubEnv("NODE_ENV", "production"); // Vitest sets "test", which would build a dev bundle
  folder = await mkdtemp(join(await realpath(tmpdir()), "compose-typescript-markdown-"));
  for (const name of Object.keys(PAGES) as Name[]) apps[name] = await buildApp(name);
}, 90_000);
afterAll(async () => {
  vi.unstubAllEnvs();
  await rm(folder, { recursive: true, force: true });
});

const PARSER = /^markdown\/(parser|entities)\//;
/** Texts that only the parser has, in case its files get other names. */
const PARSER_WORDS = /CDATA|blockquote body|thetasym/;
const kilobytes = (name: Name) => (gzipSync(apps[name].code).length - gzipSync(apps.none.code).length) / 1000;

describe("compose-typescript/markdown in a build", () => {
  it.each(["loaded", "ui", "material"] as const)("brings no parser to a page whose text is read in load(): %s", (name) => {
    const { html, code, modules } = apps[name];
    expect(modules.some((id) => id.startsWith("markdown/content/"))).toBe(true);
    expect(modules.filter((id) => PARSER.test(id))).toEqual([]);
    expect(code).not.toMatch(PARSER_WORDS);
    // And the text is there before any JavaScript runs, with the complete table of names.
    expect(html).toMatch(/<h2[^>]*id="title"[^>]*>Title<\/h2>/);
    expect(html).toContain("©");
    expect(html).toContain("ℋ");
    expect(html).toMatch(/<a [^>]*href="\/about"/);
  });
  it("brings it to a page that reads a text in the browser, without the complete table", () => {
    const { html, code, modules } = apps.growing;
    expect(modules.some((id) => PARSER.test(id))).toBe(true);
    expect(code).toMatch(PARSER_WORDS);
    expect(modules).not.toContain("markdown/entities/all-names.ts");
    expect(html).toContain("&amp;HilbertSpace;");
  });
  it("brings the complete table only when it is given", () => {
    expect(apps.complete.modules).toContain("markdown/entities/all-names.ts");
    expect(apps.complete.html).toContain("ℋ");
  });
  it("brings nothing to a page without Markdown", () => expect(apps.none.modules.filter((id) => id.startsWith("markdown/"))).toEqual([]));
  it("stays small", () => {
    const sizes = Object.fromEntries((Object.keys(PAGES) as Name[]).map((name) => [name, Number(kilobytes(name).toFixed(1))]));
    if (process.env.MARKDOWN_SIZES) process.stdout.write(`\nkB of gzip more than a page without Markdown: ${JSON.stringify(sizes)}\n`);
    expect(sizes.loaded).toBeLessThan(6);
    expect(sizes.growing - sizes.loaded).toBeLessThan(13);
    expect(sizes.complete - sizes.growing).toBeGreaterThan(8);
  });
});
