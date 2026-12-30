import { realpathSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { serverFileOf } from "./server-file.js";

/** The one part of the framework that needs Node. A page may use it in its load(). */
const SHARE_IMAGE = `${fileURLToPath(new URL("../src/share-image", import.meta.url)).replaceAll("\\", "/")}/`;

const namesIn = (pattern) => {
  if (!pattern) return [];
  if (pattern.type === "Identifier") return [pattern.name];
  if (pattern.type === "ObjectPattern") return pattern.properties.flatMap((p) => namesIn(p.type === "RestElement" ? p.argument : p.value));
  if (pattern.type === "ArrayPattern") return pattern.elements.flatMap(namesIn);
  return namesIn(pattern.left ?? pattern.argument);
};

/** The names of a module, and the modules that it passes on as a whole. */
const readExports = (ast) => {
  const names = new Set();
  const passedOn = [];
  for (const node of ast.body) {
    if (node.type === "ExportDefaultDeclaration") names.add("default");
    else if (node.type === "ExportAllDeclaration") node.exported ? names.add(node.exported.name ?? node.exported.value) : passedOn.push(node.source.value);
    else if (node.type === "ExportNamedDeclaration") {
      for (const { exported } of node.specifiers ?? []) names.add(exported.name ?? exported.value);
      if (node.declaration?.id) names.add(node.declaration.id.name);
      for (const { id } of node.declaration?.declarations ?? []) for (const name of namesIn(id)) names.add(name);
    }
  }
  return { names: [...names], passedOn };
};

/**
 * What is in src/server.ts, src/server, and next to a server file src/api, never gets into the browser, whatever imports it. A page imports such files for its
 * load() and its actions, which are taken out of the browser code, but the import stays, and with it whatever the file does on its own,
 * such as opening a database. So the browser gets a stand-in with the same names. Nothing of it is left in a build that does not use it.
 */
export const keepOnServer = (serverEntry) => {
  let root;
  let isTest = false;
  let isAsset = () => false;
  /** Folders and files, also under the name that a link leads to: that is how Vite calls what is in a linked folder. */
  const placesOf = (path) => {
    const file = join(root, path);
    try {
      return [...new Set([file, realpathSync(file)])].map((place) => place.replaceAll("\\", "/"));
    } catch {
      return [file.replaceAll("\\", "/")];
    }
  };
  // "/src/server/index.ts" stands for the whole folder, like "/src/server.ts" for the folder next to it.
  const serverFolder = /\/index\.\w+$/.test(serverEntry) ? dirname(serverEntry) : serverEntry.replace(/\.\w+$/, "");
  const apiFolder = `${dirname(serverFolder) === "/" ? "" : dirname(serverFolder)}/api`;
  const isServerFile = (id) => {
    if (!root) return false;
    const file = id.split("?")[0].replaceAll("\\", "/");
    const isIn = (path) => placesOf(path).some((place) => file === place || file.startsWith(`${place}/`));
    if (file.startsWith(SHARE_IMAGE)) return true;
    if (isIn(serverEntry) || isIn(serverFolder)) return true;
    // Without a server file it can be the code that asks an API, which belongs into the browser.
    return isIn(apiFolder) && serverFileOf(root, serverEntry) !== null;
  };
  const nameOf = (id) => id.replaceAll("\\", "/").startsWith(SHARE_IMAGE) ? "compose-typescript/share-image" : relative(root, id.split("?")[0]).replaceAll("\\", "/");
  const HINT = "Use it only in load(), staticPaths(), actions, shareImage, and src/api.";

  const assets = {
    // Vite writes a picture or a PDF into the public folder as soon as something imports it, even when nothing uses it in the end.
    name: "compose-typescript:server-files",
    enforce: "pre",
    load(id) {
      if (isTest || this.environment.config.consumer !== "client" || !isServerFile(id)) return null;
      return isAsset(id.split("?")[0]) || /[?&]url\b/.test(id) ? { code: 'export default "";', moduleType: "js" } : null;
    },
  };
  return [assets, {
    name: "compose-typescript:server-only",
    enforce: "post",
    configResolved(config) {
      root = config.root;
      isAsset = config.assetsInclude;
      isTest = config.plugins.some(({ name }) => name === "vitest" || name.startsWith("vitest:"));
    },
    transform(code, id) {
      // A test looks like a browser, and is where code of the server gets tested.
      if (isTest || this.environment.config.consumer !== "client" || !isServerFile(id)) return null;
      const { names, passedOn } = readExports(this.parse(code));
      const message = JSON.stringify(`${nameOf(id)} only runs on the server. ${HINT}`);
      return {
        code: [
          `const stop = () => { throw new Error(${message}); };`,
          "const standIn = /* @__PURE__ */ new Proxy(stop, { get: stop, apply: stop, construct: stop });",
          names.length ? `export { ${names.map((name) => `standIn as ${name}`).join(", ")} };` : "export {};",
          ...passedOn.map((source) => `export * from ${JSON.stringify(source)};`),
        ].join("\n"),
        map: null, moduleSideEffects: false,
      };
    },
    generateBundle(_options, bundle) {
      if (this.environment.config.consumer !== "client") return;
      for (const chunk of Object.values(bundle)) {
        for (const [id, { renderedLength }] of Object.entries(chunk.modules ?? {})) {
          if (!renderedLength || !isServerFile(id)) continue;
          const importers = (this.getModuleInfo(id)?.importers ?? []).filter((file) => !isServerFile(file)).map(nameOf);
          this.error(`${nameOf(id)} only runs on the server, but code for the browser uses it. ${HINT}${importers.length ? ` It is imported by ${importers.join(", ")}.` : ""}`);
        }
      }
    },
  }];
};
