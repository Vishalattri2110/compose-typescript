import { readFile, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join, relative, resolve } from "node:path";
import { gzipSync } from "node:zlib";
import { bytesPerSource } from "./source-map-bytes.js";

const MAX_PAGES = 30;
const MAX_PARTS = 6;
/** Below this, a difference is noise of the compression. */
const MIN_CHANGE = 50;

/** Next to the build and not in it, because everything in there is public. */
export const reportFileOf = (config) => `${resolve(config.root, config.build.outDir)}-report.json`;

const packageOf = (file) => /^(?:@[^/]+\/)?[^/]+/.exec(file.split("/node_modules/").at(-1))[0];

/** What somebody can do something about: a file of the app, a package, or a component of the framework. */
export const createPartNames = ({ root, framework }) => (module) => {
  if (module.startsWith("\0")) return "vite";
  const file = module.split("?")[0].replaceAll("\\", "/");
  if (file.startsWith(`${framework}src/`)) {
    const [area, ...rest] = file.slice(framework.length + 4).split("/");
    const topic = rest.length > 1 ? rest[0] : "";
    if (area === "ui" || area === "material") return `compose-typescript/${area} ${topic}`.trim();
    return `compose-typescript ${area.replace(/\.ts$/, "")}${area === "basic" && topic ? `/${topic}` : ""}`;
  }
  if (file.includes("/node_modules/")) return packageOf(file);
  return relative(root, file).replaceAll("\\", "/");
};

const kB = (bytes) => `${(bytes / 1000).toFixed(1)} kB`;
const change = (now, before) => {
  if (before === undefined) return "";
  const difference = now - before;
  return Math.abs(difference) < MIN_CHANGE ? "" : `  ${difference > 0 ? "+" : "-"}${kB(Math.abs(difference))}`;
};
const bySize = (sizes) => Object.fromEntries(Object.entries(sizes).sort((a, b) => b[1] - a[1]).map(([name, bytes]) => [name, Math.round(bytes)]));

/** Files that the HTML asks for by itself: the start file, styles, and what is fetched ahead. */
const filesIn = (html, base) =>
  [...html.matchAll(/<(?:link|script)\b[^>]*?\b(?:href|src)="([^"]+\.(?:js|css))"/g)].map((m) => m[1]).filter((file) => file.startsWith(base)).map((file) => file.slice(base.length));

/**
 * What each page downloads, and which part brings the most. Sizes are those of the finished files, compressed with gzip. A file is
 * compressed as a whole, so its parts share that size by how much of the minified code is theirs.
 */
export const createBundleReport = (framework) => {
  /** file -> part -> bytes of minified code */
  const partsOf = new Map();
  /** Start files with what they import. */
  let shared = [];
  let config;

  return {
    readBundle(bundle, resolved) {
      config = resolved;
      const nameOf = createPartNames({ root: config.root, framework });
      const outDir = resolve(config.root, config.build.outDir);
      const seen = new Set();
      const follow = (name) => {
        const chunk = bundle[name];
        if (!chunk || seen.has(name)) return;
        seen.add(name);
        for (const file of [...chunk.imports, ...(chunk.viteMetadata?.importedCss ?? [])]) bundle[file]?.type === "chunk" ? follow(file) : seen.add(file);
      };
      partsOf.clear();
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== "chunk") continue;
        if (chunk.isEntry) follow(chunk.fileName);
        const parts = {};
        const folder = dirname(join(outDir, chunk.fileName));
        for (const [source, bytes] of bytesPerSource(chunk.code, chunk.map)) {
          const part = nameOf(source.startsWith("\0") ? source : resolve(folder, source));
          parts[part] = (parts[part] ?? 0) + bytes;
        }
        partsOf.set(chunk.fileName, parts);
      }
      shared = [...seen];
    },

    /** The maps were only made to be read. */
    removeMaps: (bundle) =>
      Promise.all(Object.keys(bundle).filter((name) => /\.[cm]?js$/.test(name)).map((name) => rm(join(resolve(config.root, config.build.outDir), `${name}.map`), { force: true }))),

    /**
     * `pages`: HTML of the exported addresses. `routes`: all of them, with the files that their HTML names. Where one route has several
     * addresses, the report has the heaviest. `shell`: the HTML that all addresses share when the browser renders them.
     */
    async write({ routes, files, pages, shell }) {
      const outDir = resolve(config.root, config.build.outDir);
      const known = new Map();
      const sizeOf = async (file) => {
        if (!known.has(file)) known.set(file, await readFile(join(outDir, file)).then((content) => gzipSync(content).length, () => 0));
        return known.get(file);
      };
      const measure = async (names) => {
        const result = { js: 0, css: 0, parts: {} };
        for (const file of names) {
          const size = await sizeOf(file);
          result[file.endsWith(".css") ? "css" : "js"] += size;
          const parts = partsOf.get(file) ?? { [`styles ${basename(file).replace(/-[^-]+\.css$/, "")}`]: 1 };
          const all = Object.values(parts).reduce((sum, bytes) => sum + bytes, 0) || 1;
          for (const [part, bytes] of Object.entries(parts)) result.parts[part] = (result.parts[part] ?? 0) + (size * bytes) / all;
        }
        return { ...result, parts: bySize(result.parts) };
      };

      const strip = (list = []) => list.map((file) => file.slice(config.base.length));
      const report = { compression: "gzip", everyPage: await measure(shared), pages: {}, later: {} };
      const shown = new Set(shared);
      // The first one that fits, as in the router: /about does not belong to /[...rest].
      const routeOf = (url) => routes.find(({ pattern, addresses }) => pattern !== "/404" && new RegExp(addresses).test(config.base.slice(0, -1) + url));
      for (const route of routes) {
        const { pattern, rendering } = route;
        const own = [...strip(files.pages[pattern]), ...strip(files.texts[pattern]?.[""])];
        const exported = pages.filter(({ url }) => routeOf(url) === route);
        const found = [];
        for (const { url, html } of exported.length ? exported : [{ html: rendering === "browser" ? shell : undefined }]) {
          const names = [...new Set([...shared, ...own, ...(html ? filesIn(html, config.base) : [])])];
          const { js, css, parts } = await measure(names);
          for (const name of names) shown.add(name);
          const document = html ? gzipSync(html).length : 0;
          found.push({ rendering, ...(url && { address: url }), total: document + js + css, html: document, js, css, parts });
        }
        report.pages[pattern] = found.sort((a, b) => b.total - a.total)[0];
      }
      for (const file of [...partsOf.keys()].filter((name) => !shown.has(name))) {
        // Without the hash, so that the next report finds it again.
        const name = file.replace(/^.*\/|-[^-]+\.js$/g, "");
        report.later[name in report.later ? file : name] = await measure([file]);
      }

      const target = reportFileOf(config);
      const before = await readFile(target, "utf8").then(JSON.parse, () => null);
      await writeFile(target, `${JSON.stringify(report, null, 2)}\n`);
      for (const line of describeReport(report, before)) config.logger.info(line);
      config.logger.info(`\n  All of it: ${relative(config.root, target)}`);
    },
  };
};

const partLines = (parts, before) => Object.entries(parts).slice(0, MAX_PARTS).map(([name, size]) => `    ${kB(size).padStart(9)}  ${name}${change(size, before?.[name] ?? (before && 0))}`);

/** What a page has on top of every other one. */
const ownParts = (page, every) => bySize(Object.fromEntries(Object.entries(page.parts).map(([name, size]) => [name, size - (every.parts[name] ?? 0)]).filter(([, size]) => size > 0)));

/** The report in words, with what changed since the one before. */
export const describeReport = (report, before) => {
  const pages = Object.entries(report.pages).sort((a, b) => b[1].total - a[1].total);
  const width = Math.max(4, ...pages.slice(0, MAX_PAGES).map(([pattern]) => pattern.length));
  const every = report.everyPage.js + report.everyPage.css;
  const [heaviest] = pages;
  const own = heaviest ? heaviest[1].js + heaviest[1].css - every : 0;
  const pageBefore = heaviest && before?.pages?.[heaviest[0]];
  return [
    "\n  What a page downloads, compressed",
    `    ${"".padEnd(width)}  ${"HTML".padStart(9)}  ${"JS, CSS".padStart(9)}  ${"together".padStart(9)}`,
    ...pages.slice(0, MAX_PAGES).map(([pattern, page]) =>
      `    ${pattern.padEnd(width)}  ${(page.html ? kB(page.html) : "").padStart(9)}  ${kB(page.js + page.css).padStart(9)}  ${kB(page.total).padStart(9)}${change(page.total, before?.pages?.[pattern]?.total)}`),
    ...(pages.length > MAX_PAGES ? [`    and ${pages.length - MAX_PAGES} more`] : []),
    `\n  In every page: ${kB(every)}`,
    ...partLines(report.everyPage.parts, before?.everyPage?.parts),
    ...(own > 0 ? [`\n  Only in ${heaviest[0]}, the heaviest: ${kB(own)}`, ...partLines(ownParts(heaviest[1], report.everyPage), pageBefore && ownParts(pageBefore, before.everyPage))] : []),
  ];
};
