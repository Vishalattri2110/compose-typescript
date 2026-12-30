import { readFileSync } from "node:fs";
import { join } from "node:path";

/** The editor is made with ProseMirror. Only projects that have an editor install it, so npm cannot do that for them. */
const NAMES = ["commands", "history", "inputrules", "keymap", "model", "schema-list", "state", "transform", "view"].map((name) => `prosemirror-${name}`);
export const EDITOR_HELP = `The editor needs packages that are not installed yet: npm install ${NAMES.join(" ")}`;

const readPackage = (root) => {
  try {
    return JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  } catch {
    return {};
  }
};
/** For Vite, which would find them only when the first editor is shown, and then load the page once more. */
export const installedEditorPackages = (root) => {
  const { dependencies, devDependencies } = readPackage(root);
  const own = { ...dependencies, ...devDependencies };
  return NAMES.every((name) => name in own) ? NAMES : [];
};

const STAND_IN = "\0compose-typescript:no-editor";

/**
 * Says in one sentence what to do when one of them is missing, in the dev server, in a build, and in tests. A build looks at every file before it
 * leaves out what no page uses, so it gets a stand-in first, and stops only when that is in a page. A site that shows saved texts needs no packages.
 */
export const createEditorPackages = (framework) => {
  let isBuild = false;
  const isFound = async (context, id, importer, options) => {
    const found = await context.resolve(id, importer, { ...options, skipSelf: true });
    // Vite has a stand-in for optional packages, which fails in the browser with fewer words.
    return found && !found.id.includes("optional-peer-dep") ? found : null;
  };
  return {
    name: "compose-typescript:editor-packages",
    enforce: "pre",
    configResolved({ command }) {
      isBuild = command === "build";
    },
    async resolveId(id, importer, options) {
      if (!importer?.replaceAll("\\", "/").startsWith(`${framework}src/editor/`)) return null;
      if (isBuild && id === "../engine/index.ts") {
        const engine = await this.resolve(id, importer, { ...options, skipSelf: true });
        const found = await Promise.all(NAMES.map((name) => isFound(this, name, engine.id, {})));
        return found.every(Boolean) ? engine : STAND_IN;
      }
      if (!NAMES.includes(id)) return null;
      const found = await isFound(this, id, importer, options);
      if (found) return found;
      throw new Error(EDITOR_HELP);
    },
    load: (id) => (id === STAND_IN ? `export const createEngine = () => { throw new Error(${JSON.stringify(EDITOR_HELP)}); };` : null),
    generateBundle(_options, bundle) {
      if (Object.values(bundle).some((file) => file.type === "chunk" && file.moduleIds.includes(STAND_IN))) this.error(EDITOR_HELP);
    },
  };
};
