import { placeOfName } from "./name-place.js";
import { readSilenced } from "./silence.js";
import { endOf, startOf } from "./syntax.js";

/** What a page can export, see PageModule in src/router/page.ts. All other names are kept for later versions. */
export const PAGE_EXPORTS = ["default", "meta", "rendering", "load", "staticPaths", "actions", "sitemap", "shareImage", "cacheControl", "streaming", "Placeholder"];

const namesIn = (pattern) => {
  if (!pattern) return [];
  if (pattern.type === "Identifier") return [pattern];
  if (pattern.type === "ObjectPattern") return pattern.properties.flatMap((p) => namesIn(p.value ?? p.argument));
  if (pattern.type === "ArrayPattern") return pattern.elements.flatMap(namesIn);
  return namesIn(pattern.left ?? pattern.argument);
};
/** What is still there when the types are gone. */
const valuesOf = ({ exportKind, declaration, specifiers = [] }) => {
  if (exportKind === "type" || declaration?.declare || /^TS(Interface|TypeAlias)/.test(declaration?.type)) return [];
  if (declaration) return declaration.declarations ? declaration.declarations.flatMap(({ id }) => namesIn(id)) : [declaration.id].filter(Boolean);
  return specifiers.filter((each) => each.exportKind !== "type").map(({ exported }) => exported);
};

/** Names that a page exports and nobody looks at, such as `metadata`. In the form of checkComposables(), for the file of a page. */
export const checkPageExports = (ast, code) => {
  const isSilenced = readSilenced(code);
  const rule = "unknown-page-export";
  return ast.body.filter(({ type }) => type === "ExportNamedDeclaration").flatMap(valuesOf)
    .map((node) => ({ node, name: node.name ?? node.value }))
    .filter(({ node, name }) => !PAGE_EXPORTS.includes(name) && !isSilenced(rule, startOf(node)))
    .map(({ node, name }) => ({
      rule, start: startOf(node), end: endOf(node), name: placeOfName(node, code), fixes: [],
      message: `A page exports ${name}, which means nothing here, and may mean something in a later version.`,
      help: `Move it to a file outside of pages, or take "export" away. A page can export ${PAGE_EXPORTS.join(", ")}, and types.`,
    }));
};
