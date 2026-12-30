// @vitest-environment node
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createLogger, type Logger } from "vite";
// @ts-expect-error plain JS module
import { createPartNames, describeReport } from "../plugin/bundle-report.js";
// @ts-expect-error plain JS module
import { bytesPerSource } from "../plugin/source-map-bytes.js";
import { buildFixture, fixture, type BuiltSite } from "./build-support.ts";

interface Measured { js: number; css: number; parts: Record<string, number> }
interface PageReport extends Measured { address?: string; html: number; total: number; rendering: string }
interface Report { everyPage: Measured; pages: Record<string, PageReport>; later: Record<string, Measured> }

const loggerInto = (lines: string[]): Logger => ({ ...createLogger("silent"), info: (line) => void lines.push(line) });
const sum = (parts: Record<string, number>) => Object.values(parts).reduce((a, b) => a + b, 0);

describe("the report of a build", () => {
  let site: BuiltSite;
  let report: Report;
  const lines: string[] = [];
  beforeAll(async () => {
    site = await buildFixture(fixture("split"), { bundleReport: true }, { base: "/sub/", logLevel: "info", customLogger: loggerInto(lines) });
    report = JSON.parse(await readFile(join(site.dir, "dist-report.json"), "utf8"));
  }, 60_000);
  afterAll(() => site.dispose());

  it("counts the files that the HTML of a page names, as they are on the disk", async () => {
    const html = await site.read("about/index.html");
    const names = new Set([...html.matchAll(/(?:href|src)="\/sub\/(assets\/[^"]+\.(?:js|css))"/g)].map((m) => m[1]));
    const sizes = await Promise.all([...names].map(async (name) => gzipSync(await readFile(join(site.dir, "dist", name))).length));
    const { js, css, address, total, html: document } = report.pages["/about"];
    expect(address).toMatch(/^(\/id)?\/about$/);
    expect(css).toBeGreaterThan(0);
    expect(js + css).toBe(sizes.reduce((a, b) => a + b, 0));
    expect(total).toBe(js + css + document);
  });

  it("has the parts that a page shows, and says what every page shares", () => {
    expect(Object.keys(report.pages["/"].parts)).toEqual(expect.arrayContaining(["src/pages/index.ts", "src/parts/chart.ts", "src/parts/legend.ts", "compose-typescript runtime"]));
    expect(Object.keys(report.everyPage.parts)).toContain("src/main.ts");
    expect(Object.keys(report.everyPage.parts)).not.toContain("src/pages/index.ts");
    expect(report.pages["/"].js).toBeGreaterThan(report.everyPage.js);
  });

  it("knows pages that are made per request, without their HTML", () => {
    expect(report.pages["/account"]).toMatchObject({ rendering: "server", html: 0 });
    expect(Object.keys(report.pages["/account"].parts)).toContain("src/pages/account.ts");
  });

  it("shares the size of the files among their parts", () => {
    for (const { js, css, parts } of [report.everyPage, ...Object.values(report.pages)]) expect(Math.abs(sum(parts) - js - css)).toBeLessThan(Object.keys(parts).length);
  });

  it("says it in the log, and leaves no source maps behind", async () => {
    expect(lines.join("\n")).toMatch(/What a page downloads[\s\S]*\/about .* kB[\s\S]*In every page: [\s\S]*Only in \/, the heaviest: /);
    expect((await readdir(join(site.dir, "dist/assets"))).filter((name) => name.endsWith(".map"))).toEqual([]);
  });
});

it("a build without the option writes no report, and the option changes no file", async () => {
  const lines: string[] = [];
  const plain = await buildFixture(fixture("no-look"), {}, { logLevel: "info", customLogger: loggerInto(lines) });
  const measured = await buildFixture(fixture("no-look"), { bundleReport: true });
  try {
    expect((await readdir(plain.dir)).filter((name) => name.endsWith(".json"))).toEqual([]);
    expect(lines.join("\n")).not.toContain("What a page downloads");
    const names = await readdir(join(plain.dir, "dist/assets"));
    expect(await readdir(join(measured.dir, "dist/assets"))).toEqual(names);
    for (const name of names) expect(await measured.read(`assets/${name}`)).toBe(await plain.read(`assets/${name}`));
  } finally {
    await Promise.all([plain.dispose(), measured.dispose()]);
  }
}, 60_000);

it("takes its source maps away whatever the files are called", async () => {
  const names = { entryFileNames: "assets/[name]-[hash].mjs", chunkFileNames: "assets/[name]-[hash].mjs" };
  const site = await buildFixture(fixture("split"), { bundleReport: true }, { logLevel: "silent", build: { rolldownOptions: { output: names } } });
  const files = await readdir(join(site.dir, "dist"), { recursive: true });
  expect([files.some((name) => name.endsWith(".mjs")), files.filter((name) => name.endsWith(".map"))]).toEqual([true, []]);
  await site.dispose();
}, 60_000);

it("keeps the source maps of an app that wants them", async () => {
  const site = await buildFixture(fixture("no-look"), { bundleReport: true }, { build: { sourcemap: true } });
  try {
    expect((await readdir(join(site.dir, "dist/assets"))).some((name) => name.endsWith(".js.map"))).toBe(true);
  } finally {
    await site.dispose();
  }
}, 60_000);

it("counts an app that renders in the browser with the HTML that all its addresses share", async () => {
  const site = await buildFixture(fixture("installable"), { bundleReport: true });
  try {
    const { pages }: Report = JSON.parse(await readFile(join(site.dir, "dist-report.json"), "utf8"));
    const html = gzipSync(await site.read("index.html")).length;
    expect(Object.keys(pages)).toContain("/");
    for (const page of Object.values(pages)) expect(page).toMatchObject({ rendering: "browser", html, total: html + page.js + page.css });
  } finally {
    await site.dispose();
  }
}, 60_000);

describe("the names of parts", () => {
  const nameOf = createPartNames({ root: "/work/shop", framework: "/work/compose-ts/" });
  it.each([
    ["/work/shop/src/pages/index.ts", "src/pages/index.ts"],
    ["/work/shop/src/icon.svg?raw", "src/icon.svg"],
    ["/work/shop/node_modules/maplibre-gl/dist/map.js", "maplibre-gl"],
    ["/work/shop/node_modules/a/node_modules/@team/dates/index.js", "@team/dates"],
    ["/work/compose-ts/src/ui/button/button.ts", "compose-typescript/ui button"],
    ["/work/compose-ts/src/material/index.ts", "compose-typescript/material"],
    ["/work/compose-ts/src/basic/data-table/table-head.ts", "compose-typescript basic/data-table"],
    ["/work/compose-ts/src/runtime/state.ts", "compose-typescript runtime"],
    ["\0vite/preload-helper.js", "vite"],
  ])("%s is %s", (module, name) => expect(nameOf(module)).toBe(name));
});

it("reads how much of the code comes from each source", () => {
  // Line 1: "aaaa" from the first source, "bb" from the second. Line 2: "cc" from nowhere, "aaa" from the first.
  expect([...bytesPerSource("aaaabb\nccaaa", { sources: ["a.ts", "b.ts"], mappings: "AAAA,ICAA;A,EDCA" })]).toEqual([["a.ts", 7], ["b.ts", 2]]);
  expect(bytesPerSource("x", null).size).toBe(0);
});

describe("the report in words", () => {
  const page = (total: number, parts: Record<string, number>) => ({ html: 0, js: total, css: 0, total, parts });
  const report = (home: number, table: number) => ({
    everyPage: { js: 1000, css: 0, parts: { runtime: 1000 } },
    pages: { "/": page(home, { runtime: 1000, table }), "/about": page(1000, { runtime: 1000 }) },
  });

  it("names what changed since the last one, and leaves out what is only noise", () => {
    const text = describeReport(report(9000, 8000), report(6000, 5000)).join("\n");
    expect(text).toMatch(/\/ .*9\.0 kB {2}\+3\.0 kB/);
    expect(text).toMatch(/table {2}\+3\.0 kB/);
    expect(text).toMatch(/\/about .*1\.0 kB$/m);
    expect(describeReport(report(9000, 8000), report(9030, 8030)).join("\n")).not.toMatch(/ [+-]\d/);
  });

  it("says nothing about changes the first time", () => {
    expect(describeReport(report(9000, 8000), null).join("\n")).not.toMatch(/ [+-]\d/);
  });

  it("is short for a site with many pages", () => {
    const pages = Object.fromEntries(Array.from({ length: 45 }, (_, i) => [`/page-${i}`, page(1000 + i, { runtime: 1000 })]));
    expect(describeReport({ ...report(1, 1), pages }, null).join("\n")).toContain("and 15 more");
  });
});
