// @vitest-environment node
import { execFile } from "node:child_process";
import { existsSync, globSync, readFileSync } from "node:fs";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "..");
const run = promisify(execFile);
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");
const NAMES = globSync("skills/convert-*", { cwd: ROOT }).map((path) => path.replace(/^skills./, "")).sort();
const skills = NAMES.map((name) => ({ name, text: read(`skills/${name}/SKILL.md`) }));
/** Everything with a table, except the guides that are pages of the documentation. The tests of the website check those. */
const tables = [
  ...skills.map(({ name, text }) => ({ file: `${name}/SKILL.md`, text })),
  ...["from-vue", "from-svelte", "from-astro", "to-compose-typescript"].map((name) => `convert-${name}/references/guide.md`).map((file) => ({ file, text: read(`skills/${file}`) })),
];

const { exports } = JSON.parse(read("package.json")) as { exports: Record<string, unknown> };
/** Everything that an app can import by its name, out of the lists of the first skill, and what a chain of Modifier has. */
const known = new Set<string>();
const modifiers = new Set<string>();
for (const file of globSync("skills/compose-typescript/references/api/*.md", { cwd: ROOT })) {
  for (const [, name, member] of read(file).matchAll(/^(?:type )?([A-Za-z]\w*)(?:\.(\w+)\()?/gm)) {
    known.add(name);
    if (name === "Modifier" && member) modifiers.add(member);
  }
}
/** Not from here: components of the project itself, names that stand for any other, and what the language and the browser have. */
const OTHERS = new Set([
  "Row", "Panel", "PATH", "TagRow", "ItemRow", "Counter", "Item", "rememberCounter", "confetti", "start", "Date", "JSON", "Zod", "VITE_",
  "HTML", "CSS", "Markdown", "JavaScript", "CMS", "API", "MDX", "RSS", "SVG",
]);

const cellsOf = (text: string) => [...text.matchAll(/^\| .+? \| (.+) \|$/gm)].map((m) => m[1]).filter((cell) => cell !== "Here" && !cell.startsWith("---"));
const codeOf = (text: string) => [...text.matchAll(/`([^`]+)`/g)].map(([, code]) => code.replace(/"[^"]*"/g, '""'));

describe("the skills that convert a project", () => {
  it("are all there", () => {
    expect(NAMES).toEqual(["convert-from-astro", "convert-from-jetpack-compose", "convert-from-react", "convert-from-svelte", "convert-from-vue", "convert-to-compose-typescript"]);
    const { plugins } = JSON.parse(read(".claude-plugin/marketplace.json")) as { plugins: { name: string }[] };
    expect(plugins.map(({ name }) => name).filter((name) => name.startsWith("convert-")).sort()).toEqual(NAMES);
    const page = read("website/content/docs/ai-assistants.md");
    for (const name of NAMES) expect(page).toContain(`| \`${name}\` |`);
  });

  it("have what they share from one place", async () => {
    await expect(run(process.execPath, [join(ROOT, "scripts/make-convert-guides.mjs"), "--check"])).resolves.toMatchObject({ stderr: "" });
  });

  it("say the same about how to work", () => {
    const [first, ...others] = skills.map(({ text }) => /^## How to work$[\s\S]*?(?=^## )/m.exec(text)![0]);
    expect(first.length).toBeGreaterThan(1000);
    for (const other of others) expect(other).toBe(first);
  });

  it.each(skills)("$name follows the rules for skills", ({ name, text }) => {
    const [, head, body] = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text)!;
    const description = /^description: (.*)$/m.exec(head)![1];
    expect(head).toContain(`name: ${name}\n`);
    expect(description.length).toBeGreaterThan(100);
    expect(description.length).toBeLessThanOrEqual(1024);
    // A colon with a space would begin something new in YAML.
    expect(description).not.toMatch(/: |[<>]/);
    expect(body.split("\n").length).toBeLessThan(200);
  });

  it.each(NAMES)("every file, entry, and skill that %s names exists", (name) => {
    for (const file of globSync("**/*.md", { cwd: join(ROOT, "skills", name) })) {
      const text = read(`skills/${name}/${file}`);
      for (const [, link] of text.matchAll(/\]\(([^)#]+)/g)) if (!link.startsWith("https:")) expect(existsSync(join(ROOT, "skills", name, dirname(file), link)), link).toBe(true);
      for (const [, path] of text.matchAll(/`(references\/api\/[\w-]+\.md)`/g)) expect(existsSync(join(ROOT, "skills/compose-typescript", path)), path).toBe(true);
      for (const [, entry] of text.matchAll(/`compose-typescript(\/[a-z/]+)`/g)) expect(exports, entry).toHaveProperty([`.${entry}`]);
      for (const [, other] of text.matchAll(/`(convert-[a-z-]+)`/g)) expect(NAMES).toContain(other);
    }
  });

  it.each(tables)("$file names only what exists", ({ text }) => {
    const cells = cellsOf(text);
    expect(cells.length).toBeGreaterThan(5);
    const code = cells.flatMap(codeOf);
    const called = code.flatMap((span) => [...span.matchAll(/(?<![.\w$/-])([A-Z]\w+|(?:remember|mutable|define|create|stored|animate)[A-Z]\w*|\w+(?=\())/g)]).map((m) => m[1]);
    const own = new Set(["if", "switch", "for", "fetch", "load", "import", "addEventListener", "clearInterval", "staticPaths", "async"]);
    expect(called.filter((name) => !known.has(name) && !OTHERS.has(name) && !own.has(name))).toEqual([]);
    const methods = code.flatMap((span) => [...span.matchAll(/(?:\bModifier|\bm|\))\.(\w+)\(/g)]).map((m) => m[1]);
    expect(methods.filter((name) => !modifiers.has(name))).toEqual([]);
  });

  it.each(tables)("$file knows what an effect gives to its function", ({ text }) => {
    // launch() passes the signal itself, and TypeScript does not read tables.
    expect(text).not.toMatch(/LaunchedEffect\([^|]*?async \((?!\{ signal \}\))/);
  });

  it("TypeScript accepts the examples of the guides", async () => {
    // Inside node_modules, so TypeScript finds the types of vite from there.
    const folder = await mkdtemp(join(ROOT, "node_modules/.convert-"));
    try {
      const files: string[] = [];
      for (const { file, text } of tables) {
        for (const [, path, code] of text.matchAll(/^```ts (\S+)\n([\s\S]*?)^```$/gm)) {
          const target = join(folder, dirname(file), path);
          await mkdir(dirname(target), { recursive: true });
          await writeFile(target, code);
          files.push(target);
        }
      }
      expect(files.length).toBeGreaterThanOrEqual(3);
      await mkdir(join(folder, "node_modules"));
      await symlink(ROOT, join(folder, "node_modules/compose-typescript"));
      const { compilerOptions } = JSON.parse(read("tsconfig.json"));
      await writeFile(join(folder, "tsconfig.json"), JSON.stringify({ compilerOptions, files: [...files, join(ROOT, "tests/skill/convert-context.d.ts")] }));
      const errors = await run(join(ROOT, "node_modules/.bin/tsc"), ["-p", folder, "--pretty", "false"], { cwd: folder }).then(() => "", (error) => error.stdout);
      expect(errors).toBe("");
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  }, 60_000);
});
