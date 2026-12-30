import { cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { brotliDecompress } from "node:zlib";

const PACKAGE = "compose-typescript-pictures";
/** What picturesForUpload() asks for in a browser that cannot write WebP. */
const ENCODER = "virtual:compose-typescript/webp-encoder";
const MISSING = `\0${ENCODER}`;
const HOW = `Run: npm install ${PACKAGE}`;

/** Next to the bundle for the server. It has threads and Wasm, which a bundle of one file cannot hold. */
const FOLDER = "pictures";
const IN_BUNDLE = `./${FOLDER}/index.mjs`;
const unpack = promisify(brotliDecompress);

/**
 * The package for smaller pictures is installed by whoever needs it, so the framework only knows its name. The browser gets the encoder for WebP as
 * files of their own. For the server the package stays whole, in a folder next to the bundle.
 */
export const picturesPackage = () => {
  let config;
  return {
    name: "compose-typescript:pictures-package",
    enforce: "pre",
    configResolved(resolved) {
      config = resolved;
    },
    async resolveId(source, importer, options) {
      if (source === ENCODER) return (await this.resolve(`${PACKAGE}/webp`, join(config.root, "package.json"), { ...options, skipSelf: true })) ?? MISSING;
      if (source !== PACKAGE && source !== `${PACKAGE}/single`) return null;
      const found = await this.resolve(source, importer, { ...options, skipSelf: true });
      if (!found) this.error(`${PACKAGE} is not installed. ${HOW}`);
      const isServerBuild = config.command === "build" && this.environment.config.consumer === "server";
      return isServerBuild && source === PACKAGE ? { id: IN_BUNDLE, external: true } : found;
    },
    load(id) {
      if (id !== MISSING) return null;
      return `export const encodeWebp = () => Promise.reject(new Error(${JSON.stringify(`This browser cannot write WebP by itself. The package ${PACKAGE} can do it there. ${HOW}`)}));`;
    },
  };
};

export const usesPicturesPackage = async (dir) => (await readFile(join(dir, "app.mjs"), "utf8")).includes(JSON.stringify(IN_BUNDLE));

/** The package next to a bundle in `dir` that imports it. */
export const addPicturesPackage = async (dir, root) => {
  if (!(await usesPicturesPackage(dir))) return;
  const { createRequire } = await import("node:module");
  // The entry is node/index.js. A link leads to the real folder.
  const from = dirname(dirname(createRequire(join(root, "package.json")).resolve(PACKAGE)));
  const to = join(dir, FOLDER);
  await mkdir(to, { recursive: true });
  await Promise.all(["core", "node", "codecs", "LICENSE", "NOTICE"].map((name) => cp(join(from, name), join(to, name), { recursive: true })));
  // Whatever folder this ends up in, its files are modules.
  await writeFile(join(to, "package.json"), '{ "type": "module" }\n');
  await writeFile(join(to, "index.mjs"), 'export * from "./node/index.js";\n');
};

/**
 * Cloudflare has neither threads nor files. There the codecs are modules, which the host compiles before anything runs, and each is only asked for
 * when a picture needs it.
 */
export const picturesForCloudflare = async (dir, root) => {
  if (!(await usesPicturesPackage(dir))) return;
  const { createRequire } = await import("node:module");
  const from = dirname(dirname(createRequire(join(root, "package.json")).resolve(PACKAGE)));
  const to = join(dir, FOLDER);
  await cp(join(from, "single"), join(to, "single"), { recursive: true });
  const names = [];
  for (const file of (await readdir(join(to, "codecs"))).filter((name) => /\.wasm(\.br)?$/.test(name))) {
    const bytes = await readFile(join(from, "codecs", file));
    const name = file.replace(/\.wasm(\.br)?$/, "");
    names.push(name);
    if (!file.endsWith(".br")) continue;
    await writeFile(join(to, "codecs", `${name}.wasm`), await unpack(bytes));
    await rm(join(to, "codecs", file));
  }
  await rm(join(to, "node"), { recursive: true });
  await writeFile(join(to, "index.mjs"), `import { createPictures as create, PictureError } from "./single/index.js";

const codecs = {
${names.map((name) => `  ${JSON.stringify(name)}: () => import("./codecs/${name}.wasm"),`).join("\n")}
};
export const createPictures = (options) => create({ codecs, ...options });
export { PictureError };
`);
};
