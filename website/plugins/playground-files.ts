import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import composeTs from "compose-typescript/vite";
import { build, type Plugin, type Rolldown } from "vite";
import type { FrameworkFiles } from "../shared/playground/files.ts";
import { standsAlone } from "../shared/content/stands-alone.ts";
import { FRAMEWORK, publicEntries } from "./api-reference.ts";
import { listFiles } from "./docs.ts";
import { ROOT } from "./sites.ts";

/** Below the address of the site. The page asks for them there, see shared/playground/framework-files.ts. */
const FOLDER = "playground/files/";
/** Only for servers and service workers. */
const NOT_IN_A_FRAME = /\/(?:share-image|server|pwa|passkeys)$/;
const START = "#start";
const PROGRAM = "#program";

/** Files of the framework by name, and what the page has to know about them. */
export interface BuiltFiles {
  code: Map<string, string>;
  about: FrameworkFiles;
  /** What `Colors`, `Spacing`, and other objects of names have in them, by module. */
  members: Record<string, Record<string, string[]>>;
}

/** Files are given to the frame as text and have no address there, so they ask for each other by name. */
const nameImports = (code: string, files: readonly string[]): string =>
  files.reduce((text, file) => text.replaceAll(`"./${file}"`, `"#${file}"`).replaceAll(`'./${file}'`, `'#${file}'`).replaceAll(`\`./${file}\``, `\`#${file}\``), code);

const isPlainObject = (value: unknown): value is object => typeof value === "object" && value !== null && Object.getPrototypeOf(value) === Object.prototype;

/** Asks the built files themselves, so nothing has to be listed by hand. */
const readMembers = async (code: Map<string, string>, about: FrameworkFiles): Promise<BuiltFiles["members"]> => {
  const folder = await mkdtemp(join(ROOT, "node_modules/.playground-"));
  try {
    await writeFile(join(folder, "package.json"), JSON.stringify({ type: "module", imports: Object.fromEntries([...code.keys()].map((file) => [`#${file}`, `./${file}`])) }));
    await Promise.all([...code].map(([file, text]) => writeFile(join(folder, file), text)));
    const members: BuiltFiles["members"] = {};
    for (const module of ["compose-typescript", "compose-typescript/ui", "compose-typescript/material"]) {
      const all = (await import(pathToFileURL(join(folder, about.fileOf[module])).href)) as Record<string, unknown>;
      members[module] = Object.fromEntries(Object.entries(all).flatMap(([name, value]) => (/^[A-Z]/.test(name) && isPlainObject(value) ? [[name, Object.keys(value)]] : [])));
    }
    return members;
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
};

/** Builds the framework and its design systems as files for the frame of the playground. */
export const buildFrameworkFiles = async (): Promise<BuiltFiles> => {
  const entries = [...publicEntries().filter(({ from }) => !NOT_IN_A_FRAME.test(from)), { from: "compose-typescript/runtime", file: "src/runtime/composer.ts" }];
  /** The bundler wants names that can be files: "compose-typescript/ui/date" becomes "compose-typescript.ui.date". */
  const inputs = new Map(entries.map(({ from, file }) => [from.replaceAll("/", "."), { from, file: FRAMEWORK + file }]));
  inputs.set("start", { from: START, file: `${ROOT}shared/playground/frame/start.ts` });
  const { output } = (await build({
    root: ROOT, configFile: false, logLevel: "error", publicDir: false, mode: "production",
    plugins: [composeTs({ prerender: false })],
    build: {
      write: false, modulePreload: false, assetsInlineLimit: 0,
      rolldownOptions: {
        input: Object.fromEntries([...inputs].map(([name, { file }]) => [name, file])),
        external: [PROGRAM], preserveEntrySignatures: "strict",
        output: { entryFileNames: "[name]-[hash].js", chunkFileNames: "[name]-[hash].js", assetFileNames: "[name]-[hash][extname]" },
      },
    },
  })) as Rolldown.RolldownOutput;

  const chunks = output.filter((file) => file.type === "chunk");
  const names = chunks.map(({ fileName }) => fileName);
  const about: FrameworkFiles = { modules: {}, fileOf: {}, needs: {} };
  const code = new Map<string, string>();
  for (const chunk of chunks) {
    code.set(chunk.fileName, nameImports(chunk.code, names));
    about.needs[chunk.fileName] = [...chunk.imports, ...chunk.dynamicImports].filter((file) => names.includes(file));
    const input = chunk.isEntry && inputs.get(chunk.name);
    if (!input) continue;
    about.fileOf[input.from] = chunk.fileName;
    if (input.from !== START) about.modules[input.from] = chunk.exports.toSorted();
  }
  // In the order of the package: a name that is in two modules belongs to the first.
  about.modules = Object.fromEntries(entries.map(({ from }) => [from, about.modules[from]]));
  return { code, about, members: await readMembers(code, about) };
};

/** Live examples that run on their own, by the name they have in the address of the playground: "ui/button/variants". */
export const examplesAlone = async (): Promise<Map<string, string>> => {
  const files = listFiles("{src,ui/src,material/src}/examples/*/*.ts");
  const all = await Promise.all(files.map(async (file) => [file.replace(/^src\/|src\//, "").replace("examples/", "").replace(/\.ts$/, ""), await readFile(ROOT + file, "utf8")] as const));
  return new Map(all.filter(([, code]) => standsAlone(code)));
};

/** "virtual:playground-files" holds what the page has to know, and the files themselves are next to it. */
const playgroundFiles = (): Plugin => {
  const ID = "virtual:playground-files";
  let files: Promise<BuiltFiles> | undefined;
  const getFiles = () => (files ??= buildFrameworkFiles());
  return {
    name: "website:playground-files",
    resolveId: (id) => (id === ID ? { id: `\0${ID}`, moduleSideEffects: false } : null),
    async load(id) {
      if (id !== `\0${ID}`) return null;
      // Nothing of the playground runs while pages are exported.
      if (this.environment.config.consumer !== "client") return "export default null; export const members = null;";
      const { code, about, members } = await getFiles();
      if (this.environment.config.command === "build") {
        for (const [file, source] of code) this.emitFile({ type: "asset", fileName: FOLDER + file, source });
        for (const [name, source] of await examplesAlone()) this.emitFile({ type: "asset", fileName: `${FOLDER}examples/${name}.txt`, source });
      }
      const parse = (value: unknown) => `JSON.parse(${JSON.stringify(JSON.stringify(value))})`;
      return `export default ${parse(about)};\nexport const members = ${parse(members)};`;
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const name = req.url!.split("?")[0].split(`/${FOLDER}`)[1];
        if (!name) return next();
        void (async () => {
          const text = name.startsWith("examples/") ? (await examplesAlone()).get(name.slice("examples/".length, -".txt".length)) : (await getFiles()).code.get(name);
          if (text === undefined) return next();
          res.writeHead(200, { "Content-Type": name.endsWith(".js") ? "text/javascript" : "text/plain; charset=utf-8", "Cache-Control": "no-store" }).end(text);
        })().catch(next);
      });
      server.watcher.on("change", (file) => {
        if (!file.startsWith(`${FRAMEWORK}src`) && !file.includes("/shared/playground/frame/")) return;
        files = undefined;
        for (const environment of Object.values(server.environments)) {
          const module = environment.moduleGraph.getModuleById(`\0${ID}`);
          if (module) environment.moduleGraph.invalidateModule(module);
        }
      });
    },
  };
};
export default playgroundFiles;
