import MagicString from "magic-string";

const SERVER_ONLY = new Set(["load", "staticPaths", "actions", "sitemap", "shareImage"]);

/** What only the types know, and what only wraps a value for them. The same code reads TypeScript and JavaScript. */
const TYPES_ONLY = new Set(["typeAnnotation", "returnType", "typeParameters", "typeArguments", "superTypeArguments", "implements"]);
const WRAPPERS = new Set(["TSAsExpression", "TSSatisfiesExpression", "TSNonNullExpression", "TSTypeAssertion", "TSInstantiationExpression"]);
const unwrap = (node) => {
  while (node && WRAPPERS.has(node.type)) node = node.expression;
  return node;
};

const namesIn = (pattern) => {
  if (!pattern) return [];
  if (pattern.type === "Identifier") return [pattern.name];
  if (pattern.type === "ObjectPattern") return pattern.properties.flatMap((p) => namesIn(p.type === "RestElement" ? p.argument : p.value));
  if (pattern.type === "ArrayPattern") return pattern.elements.flatMap(namesIn);
  return namesIn(pattern.left ?? pattern.argument);
};

/** Every name that is used, with its place. A name that means something else further in counts too, so too much stays rather than too little. */
const usesIn = (ast) => {
  const uses = [];
  const visit = (node, parent, key) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) return node.forEach((child) => visit(child, parent, key));
    if (typeof node.type !== "string") return;
    if (WRAPPERS.has(node.type)) return visit(node.expression, node, "expression");
    if (/^TS(Type|Interface)/.test(node.type) || node.type === "ImportDeclaration") return;
    if (node.type === "Identifier") {
      const isName = !parent.computed && ((key === "property" && parent.type === "MemberExpression") || (key === "key" && !parent.shorthand));
      if (!isName) uses.push(node);
      return;
    }
    for (const k in node) if (k !== "type" && !TYPES_ONLY.has(k)) visit(node[k], node, k);
  };
  visit(ast.body, ast, "body");
  return uses;
};

/** The places in a page that only the server runs. Refuses ways of writing them that cannot be recognized. */
const rangesInPage = (ast, file) => {
  const ranges = [];
  const refuse = (name) => {
    throw new Error(`${file}: write "export const ${name} = ..." in the page itself, so the server part can be kept out of the browser.`);
  };
  for (const node of ast.body) {
    if (node.type === "ExportAllDeclaration" && !node.exported && node.exportKind !== "type") {
      throw new Error(`${file}: "export *" could bring a load() into the browser. Name what the page exports, and write load() in the page itself.`);
    }
    if (node.type !== "ExportNamedDeclaration" || node.exportKind === "type") continue;
    for (const { exported, exportKind } of node.specifiers ?? []) {
      const name = exported.name ?? exported.value;
      if (SERVER_ONLY.has(name) && exportKind !== "type") refuse(name);
    }
    const { declaration } = node;
    if (declaration?.type === "FunctionDeclaration" && SERVER_ONLY.has(declaration.id.name)) {
      ranges.push({ start: declaration.start, end: declaration.end, replacement: `const ${declaration.id.name} = true;` });
    }
    if (declaration?.type !== "VariableDeclaration") continue;
    for (const { id, init } of declaration.declarations) {
      if (id.type !== "Identifier") {
        const name = namesIn(id).find((one) => SERVER_ONLY.has(one));
        if (name) refuse(name);
      } else if (init && SERVER_ONLY.has(id.name)) ranges.push({ start: init.start, end: init.end, replacement: "true" });
    }
  }
  return ranges;
};

/** loadLayout in createApp({ ... }), or in an object of this file that is given to it. The browser only has to know that there is one. */
const rangesInApp = (ast) => {
  const objects = new Map(ast.body.flatMap((node) => (node.declaration ?? node).declarations ?? []).map(({ id, init }) => [id.name, unwrap(init)]));
  const ranges = [];
  const visit = (node) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) return node.forEach(visit);
    if (node.type === "CallExpression" && node.callee.type === "Identifier" && node.callee.name === "createApp") {
      const given = unwrap(node.arguments[0]);
      const options = given?.type === "Identifier" ? objects.get(given.name) : given;
      for (const p of options?.type === "ObjectExpression" ? options.properties : []) {
        if (p.type === "Property" && !p.computed && (p.key.name ?? p.key.value) === "loadLayout") ranges.push({ start: p.start, end: p.end, replacement: "loadLayout: true" });
      }
    }
    for (const k in node) if (k !== "type") visit(node[k]);
  };
  visit(ast.body);
  return ranges;
};

/**
 * What only the server part has used goes as well: a connection to a database at the top of the file, and the import of its client. A
 * bundler leaves them in, because it cannot know what they do.
 */
const rangesLeftOver = (ast, ranges) => {
  const uses = usesIn(ast);
  const left = [];
  const isGone = ({ start, end }) => [...ranges, ...left].some((range) => range.start <= start && end <= range.end);
  const isOnlyForServer = (names, own) => {
    const others = uses.filter((use) => names.includes(use.name) && !(own.start <= use.start && use.end <= own.end));
    return others.length > 0 && others.every(isGone);
  };
  for (let known = -1; known !== left.length;) {
    known = left.length;
    for (const node of ast.body) {
      if (isGone(node)) continue;
      if (node.type === "ImportDeclaration") {
        const names = (node.specifiers ?? []).map(({ local }) => local.name);
        const gone = names.filter((name) => isOnlyForServer([name], node));
        if (gone.length && gone.length === names.length) left.push({ start: node.start, end: node.end, replacement: "" });
      } else if (node.type === "FunctionDeclaration" || node.type === "ClassDeclaration") {
        if (isOnlyForServer([node.id.name], node)) left.push({ start: node.start, end: node.end, replacement: "" });
      } else if (node.type === "VariableDeclaration") {
        const gone = node.declarations.filter((d) => isOnlyForServer(namesIn(d.id), d));
        if (gone.length === node.declarations.length) left.push({ start: node.start, end: node.end, replacement: "" });
        // One of several in a row: its value goes, and its name stays.
        else for (const { id, init } of gone) if (init && id.type === "Identifier" && !isGone(init)) left.push({ start: init.start, end: init.end, replacement: "undefined" });
      }
    }
  }
  return left;
};

/**
 * load(), staticPaths(), actions, sitemap, and shareImage of a page are server-only, and so is loadLayout() of the app. In the browser bundle they
 * become `true`, and what only they have used is taken out with them.
 */
export const findServerCode = (ast, { file, isPage }) => {
  const ranges = isPage ? rangesInPage(ast, file) : rangesInApp(ast);
  if (!ranges.length) return ranges;
  const all = [...ranges, ...rangesLeftOver(ast, ranges)];
  return all.filter((own) => !all.some((other) => other !== own && other.start <= own.start && own.end <= other.end));
};

/** `describe` can leave a trace of the original, which lets hot reload notice that load() was edited. */
export const stripServerExports = (code, ast, options, describe = () => "") => {
  const ranges = findServerCode(ast, options);
  if (!ranges.length) return null;
  const s = new MagicString(code);
  for (const { start, end, replacement } of ranges) s.overwrite(start, end, `${replacement}${describe(code.slice(start, end))}` || " ");
  return { code: s.toString(), map: s.generateMap({ hires: "boundary" }) };
};

/** The same in the source itself, for builds: source maps have the text of the file in them. Every line stays where it was. */
export const blankServerExports = (code, ast, options) => {
  let result = code;
  for (const { start, end, replacement } of findServerCode(ast, options).sort((a, b) => b.start - a.start)) {
    result = result.slice(0, start) + replacement + code.slice(start, end).replace(/[^\n]+/g, "") + result.slice(end);
  }
  return result;
};
