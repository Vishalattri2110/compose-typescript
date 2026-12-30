// @vitest-environment node
import { cp, mkdtemp, readdir, readFile, rename, rm, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { parseAst } from "vite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
// @ts-expect-error plain JS module
import { blankServerExports, stripServerExports } from "../plugin/strip-server-exports.js";
import type { ComposeTsOptions } from "../plugin/index.js";
import { buildFixture, fixture, type BuiltSite } from "./build-support.ts";

const everythingIn = async (dir: string): Promise<string> => {
  const names = (await readdir(dir, { recursive: true, withFileTypes: true })).filter((entry) => entry.isFile());
  return (await Promise.all(names.map((entry) => readFile(join(entry.parentPath, entry.name), "utf8")))).join("\n");
};
/** The fixture with other files, inside its folder, because "compose-typescript" is found from there. */
const withProject = async <T>(name: string, change: (root: string) => Promise<void>, work: (root: string) => Promise<T>): Promise<T> => {
  const root = await mkdtemp(join(import.meta.dirname, "fixture/.leaks-"));
  try {
    await cp(fixture(name), root, { recursive: true, filter: (file) => !file.includes("node_modules") });
    await change(root);
    return await work(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
};

describe("code of the server in a build", () => {
  let site: BuiltSite;
  beforeAll(async () => { site = await buildFixture(fixture("leaks"), {}, { build: { sourcemap: true } }); }, 60_000);
  afterAll(() => site?.dispose());

  it("is not in any file for the browser, also not in source maps and pictures", async () => {
    const code = await everythingIn(join(site.dir, "dist"));
    expect(code.match(/LEAK-[\w-]+/g)).toBeNull();
    expect(code).toContain("STAYS-title");
    expect(code).toContain("STAYS-used");
  });

  it("still runs on the server", async () => {
    const { handler } = await import(/* @vite-ignore */ pathToFileURL(join(site.dir, "dist-server/handler.mjs")).href);
    const html = await (await handler(new Request("https://leaks.test/"))).text();
    expect(html).toContain("STAYS-title STAYS-used 1</h1>");
    expect(html).toContain("menu 11"); // what loadLayout() gives back is for everybody
  });
});

describe("src/server", () => {
  const PAGE = 'import { Text } from "compose-typescript/ui";\nimport { read } from "../server/db.ts";\nexport const load = () => read();\nconst HomePage = () => Text("home");\nexport default HomePage;';
  const isLeaking = (options: ComposeTsOptions, change: (root: string) => Promise<void> = async () => {}) =>
    withProject("api", async (root) => {
      await writeFile(join(root, "src/server/db.ts"), 'console.log("LEAK-connect");\nexport const read = () => 1;');
      await writeFile(join(root, "src/pages/index.ts"), PAGE);
      await change(root);
    }, async (root) => {
      const site = await buildFixture(root, options);
      const code = await everythingIn(join(site.dir, "dist"));
      await site.dispose();
      return code.includes("LEAK-");
    });

  it("stays on the server however the option is written, and when the folder is a link", async () => {
    expect(await isLeaking({ server: "src/server.ts" })).toBe(false);
    expect(await isLeaking({ server: "./src/server.ts" })).toBe(false);
    expect(await isLeaking({}, async (root) => {
      await rename(join(root, "src/server"), join(root, "shared"));
      await symlink("../shared", join(root, "src/server"));
    })).toBe(false);
  }, 90_000);
});

describe("taking server code out of a page", () => {
  const strip = (code: string, isPage = true): string | undefined => stripServerExports(code, parseAst(code), { file: "/src/pages/a.ts", isPage })?.code;

  it("takes along what nothing else uses", () => {
    expect(strip('import { a, b } from "a";\nimport "styles";\nconst db = a();\nexport const load = () => db;')).toBe('import { a, b } from "a";\nimport "styles";\n \nexport const load = true;');
    expect(strip('import { a } from "a";\nconst db = a();\nexport async function load() { return db; }')).toBe(" \n \nexport const load = true;");
    expect(strip('const { one, two } = make();\nexport const load = () => one;\nexport default () => two;')).toContain("const { one, two } = make();");
    expect(strip('const a = x(), b = y(a);\nexport const load = () => b;')).toBe(" \nexport const load = true;");
    expect(strip('const a = x(), b = y();\nexport const load = () => a;\nexport default () => b;')).toContain("const a = undefined, b = y();");
  });

  it("leaves everything else alone", () => {
    expect(strip('import { a } from "a";\nconst unused = a();\nexport default 1;')).toBeUndefined();
    expect(strip('const watch = start();\nexport const load = () => 1;')).toContain("start()");
    expect(strip('const db = a();\nexport const load = () => db;\nexport default () => ({ db });')).toContain("a()");
    expect(strip('const db = a();\nexport const load = () => db;\nexport default (x) => x.db;')).not.toContain("a()");
  });

  it("knows loadLayout in every way of writing it", () => {
    for (const code of [
      'const menu = ask();\ncreateApp({ pages, loadLayout: () => menu });', "const menu = ask();\ncreateApp({ pages, async loadLayout() { return menu; } });",
      "const loadLayout = () => ask();\ncreateApp({ pages, loadLayout });", "const options = { pages, loadLayout: () => ask() };\ncreateApp(options);",
    ]) {
      expect(strip(code, false), code).toMatch(/\{ pages, loadLayout: true \}/);
      expect(strip(code, false), code).not.toContain("ask()");
    }
  });

  it("refuses what it cannot recognize", () => {
    expect(() => strip('export * from "../shared.ts";')).toThrow('/src/pages/a.ts: "export *" could bring a load() into the browser');
    expect(() => strip('export const { load } = make("secret");')).toThrow('write "export const load = ..." in the page itself');
    expect(() => strip("const load = 1;\nexport { load };")).toThrow('write "export const load = ..." in the page itself');
    expect(strip('export * as shapes from "../shapes.ts";\nexport { default } from "../a.ts";')).toBeUndefined();
  });

  it("keeps every line where it was in the source", () => {
    const code = 'import { a } from "a";\nconst db: A = a({\n  key: "secret",\n});\nexport const load = async () => {\n  return db;\n};\nexport const last: number = 1;';
    const blank: string = blankServerExports(code, parseAst(code, { lang: "ts" }), { file: "a.ts", isPage: true });
    expect(blank).not.toContain("secret");
    expect(blank.split("\n")).toHaveLength(code.split("\n").length);
    expect(blank.split("\n")[7]).toBe("export const last: number = 1;");
  });
});
