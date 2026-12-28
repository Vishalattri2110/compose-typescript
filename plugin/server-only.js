import { relative } from "node:path";
import { serverFileOf } from "./server-file.js";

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
 * What is in src/server.ts, src/server, and src/api never gets into the browser, whatever imports it. A page imports such files for its
 * load() and its actions, which are taken out of the browser code, but the import stays, and with it whatever the file does on its own,
 * such as opening a database. So the browser gets a stand-in with the same names. Nothing of it is left in a build that does not use it.
 */
export const keepOnServer = (serverEntry) => {
  let root;
  const isServerFile = (id) => {
    const file = id.split("?")[0];
    if (!root || !serverFileOf(root, serverEntry)) return false;
    const path = `/${relative(root, file).replaceAll("\\", "/")}`;
    const folder = serverEntry.replace(/[^/]*$/, "");
    return path === serverEntry || path.startsWith(`${serverEntry.replace(/\.\w+$/, "")}/`) || path.startsWith(`${folder}api/`);
  };
  const nameOf = (id) => relative(root, id.split("?")[0]).replaceAll("\\", "/");
  const HINT = "Use it only in load(), staticPaths(), actions, and src/api.";

  return {
    name: "compose-typescript:server-only",
    enforce: "post",
    configResolved(config) { root = config.root; },
    transform(code, id) {
      if (this.environment.config.consumer !== "client" || !isServerFile(id)) return null;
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
  };
};
