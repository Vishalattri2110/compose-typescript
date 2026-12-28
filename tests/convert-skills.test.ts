// @vitest-environment node
import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "..");
const NAMES = ["convert-from-jetpack-compose", "convert-from-react"];
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");
const skills = NAMES.map((name) => ({ name, text: read(`skills/${name}/SKILL.md`) }));

/** Everything that an app can import by its name, out of the lists of the first skill. */
const { exports } = JSON.parse(read("package.json")) as { exports: Record<string, unknown> };
const known = new Set(
  ["framework", "ui", "material", "network", "storage", "viewmodel"].flatMap((file) => [...read(`skills/compose-typescript/references/api/${file}.md`).matchAll(/^(?:type )?([A-Za-z]\w*)/gm)].map((m) => m[1])),
);
/** Not from here: components of the project itself, and names that stand for any other. */
const OTHERS = new Set(["Row", "Panel", "PATH"]);

describe("the skills that convert a project", () => {
  it("have the guides of the documentation as they are now", async () => {
    await expect(promisify(execFile)(process.execPath, [join(ROOT, "scripts/make-convert-guides.mjs"), "--check"])).resolves.toMatchObject({ stderr: "" });
  });

  it("say the same about how to work", () => {
    const how = skills.map(({ text }) => /^## How to work$[\s\S]*?(?=^## )/m.exec(text)![0]);
    expect(how[0].length).toBeGreaterThan(1000);
    expect(how[1]).toBe(how[0]);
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
    for (const [, link] of text.matchAll(/\]\(([^)#]+)/g)) expect(existsSync(join(ROOT, "skills", name, link)), link).toBe(true);
    for (const [, file] of text.matchAll(/`(references\/api\/[\w-]+\.md)`/g)) expect(existsSync(join(ROOT, "skills/compose-typescript", file)), file).toBe(true);
    for (const [, entry] of text.matchAll(/`compose-typescript(\/[a-z/]+)`/g)) expect(exports, entry).toHaveProperty([`.${entry}`]);
  });

  it.each(skills)("$name names only what exists", ({ text }) => {
    const right = [...text.matchAll(/^\| .+? \| (.+) \|$/gm)].map((m) => m[1]).filter((cell) => cell !== "Here" && !cell.startsWith("---"));
    expect(right.length).toBeGreaterThan(10);
    const called = right.flatMap((cell) => [...cell.matchAll(/`([^`]+)`/g)]).flatMap(([, code]) => [...code.replace(/"[^"]*"/g, "").matchAll(/(?<![.\w])([A-Z]\w+|remember\w*|mutable\w+|define\w+|create\w+)/g)]).map((m) => m[1]);
    expect(called.filter((name) => !known.has(name) && !OTHERS.has(name))).toEqual([]);
  });
});
