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

/** Says in one sentence what to do when one of them is missing, in the dev server, in a build, and in tests. */
export const createEditorPackages = (framework) => ({
  name: "compose-typescript:editor-packages",
  enforce: "pre",
  async resolveId(id, importer, options) {
    if (!NAMES.includes(id) || !importer?.replaceAll("\\", "/").startsWith(`${framework}src/editor/`)) return null;
    const found = await this.resolve(id, importer, { ...options, skipSelf: true });
    // Vite has a stand-in for optional packages, which fails in the browser with fewer words.
    if (found && !found.id.includes("optional-peer-dep")) return found;
    throw new Error(EDITOR_HELP);
  },
});
