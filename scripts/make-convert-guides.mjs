/**
 * Writes what several of the skills that convert a project have in common, so that nobody copies it by hand:
 *
 * - The part "How to work" of every SKILL.md. It is written in skills/convert-to-compose-typescript/SKILL.md.
 * - references/html-and-css.md. It is references/guide.md of the same skill, which is about HTML and CSS and knows no framework.
 * - references/guide.md for Jetpack Compose and React. It is the page of the documentation for people who come from there.
 *   The guides for Vue, Svelte, and Astro have no page, and are written in their skill.
 *
 *   node scripts/make-convert-guides.mjs            after a change of one of these
 *   node scripts/make-convert-guides.mjs --check    ends with an error when a file is out of date
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { FRAMEWORK, writeOrCheck } from "./framework-api.mjs";

const SITE = "https://ahmadnathanfirdaus.github.io/compose-typescript";
const COMMON = "convert-to-compose-typescript";
const PAGES = { "convert-from-jetpack-compose": "compose", "convert-from-react": "react" };
const WITHOUT_PAGE = ["convert-from-vue", "convert-from-svelte", "convert-from-astro"];

const HOW_TO_WORK = /^## How to work$[\s\S]*?(?=^## )/m;
const read = (path) => readFileSync(join(FRAMEWORK, path), "utf8");
const skillFile = (skill, file) => join(FRAMEWORK, "skills", skill, file);

/** The links of the website begin with "/", or with the name of one of its three parts. */
const absolute = (text) => text.replace(/\]\((?:(framework|ui|material):)?(\/[^)]*)\)/g, (_, part, path) => `](${SITE}${part && part !== "framework" ? `/${part}` : ""}${path})`);

const guideOf = (page) => {
  const [, title, body] = /^---\ntitle: (.*)\n[\s\S]*?\n---\n([\s\S]*)$/.exec(read(`website/content/docs/${page}.md`));
  return `# ${title}\n\nFrom ${SITE}/docs/${page}. Written by scripts/make-convert-guides.mjs, so change the page and not this file.\n\n${absolute(body)}`;
};

const [howToWork] = HOW_TO_WORK.exec(read(`skills/${COMMON}/SKILL.md`));
const [, title, body] = /^(# .*\n)\n([\s\S]*)$/.exec(read(`skills/${COMMON}/references/guide.md`));
const htmlAndCss = `${title}\nWritten by scripts/make-convert-guides.mjs, so change references/guide.md of the skill ${COMMON} and not this file.\n\n${body}`;

writeOrCheck({
  ...Object.fromEntries([...Object.keys(PAGES), ...WITHOUT_PAGE].map((skill) => [skillFile(skill, "SKILL.md"), read(`skills/${skill}/SKILL.md`).replace(HOW_TO_WORK, () => howToWork)])),
  ...Object.fromEntries(Object.entries(PAGES).map(([skill, page]) => [skillFile(skill, "references/guide.md"), guideOf(page)])),
  ...Object.fromEntries(WITHOUT_PAGE.map((skill) => [skillFile(skill, "references/html-and-css.md"), htmlAndCss])),
}, "node scripts/make-convert-guides.mjs");
