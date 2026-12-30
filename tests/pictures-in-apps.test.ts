// @vitest-environment node
import { execFile } from "node:child_process";
import { cp, mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { build } from "vite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import composeTs from "../plugin/index.js";
import { createPicturesForUpload } from "../src/image/pictures-for-upload.ts";
import { uploadPlace } from "../src/image/upload-place.ts";
import { readImageInfo } from "../src/image/index.ts";
import { fixture } from "./build-support.ts";

const run = promisify(execFile);
const SCENE = join(import.meta.dirname, "image-fixtures/scene.png");
const APP: Record<string, string> = {
  "src/main.ts": 'import { createApp } from "compose-typescript";\nexport default createApp({ pages: import.meta.glob("./pages/**/*.ts") });\n',
  "src/server.ts": 'import { createServer } from "compose-typescript/server";\nexport default createServer({ api: import.meta.glob("./api/**/*.ts") });\n',
  "src/options.ts": 'export const avatar = { widths: [40, 80], formats: ["webp"], encodeOn: "auto" } as const;\n',
  "src/api/avatar.ts": `import { apiRoute } from "compose-typescript/server";
import { createPictures } from "compose-typescript-pictures";
import { avatar } from "../options.ts";
const pictures = createPictures({ timeoutMillis: 20_000 });
export default apiRoute({
  post: async ({ readForm }) => {
    const form = await readForm();
    const formats = form.has("avif") ? ["avif"] : ["webp"];
    const made = await pictures.receive(form.getAll("photo") as File[], { ...avatar, formats: formats as "webp"[] }).catch((error) => error.kind);
    return typeof made === "string" ? { refused: made } : made.map(({ width, type, madeIn, bytes }) => ({ width, type, madeIn, start: [...bytes.slice(8, 12)] }));
  },
}, { maxBytes: 3_000_000 });
`,
  "src/pages/404.ts": 'import { BasicText } from "compose-typescript";\nexport default () => BasicText("Nothing");\n',
  "src/pages/index.ts": 'import { BasicText } from "compose-typescript";\nexport default () => BasicText("Welcome");\n',
  "src/pages/photo.ts": 'import { Image } from "compose-typescript";\nimport photo from "../photo.png?picture";\nexport default () => Image({ ...photo, contentDescription: "A disc" });\n',
  "src/pages/upload.ts": `import { Element } from "compose-typescript";
import { picturesForUpload } from "compose-typescript/image";
import { avatar } from "../options.ts";
const send = async (file: File) => { const { files } = await picturesForUpload(file, avatar); console.info(files.length); };
export default () => Element("input", { attrs: { type: "file" }, on: { change: (event: any) => void send(event.target.files[0]) } });
`,
};

let root: string;
const install = () => cp(join(import.meta.dirname, "../pictures"), join(root, "node_modules/compose-typescript-pictures"), { recursive: true });
const buildApp = async (options = {}) => {
  process.env.NODE_ENV = "production";
  try {
    const { picturesForBuild } = await import(/* @vite-ignore */ pathToFileURL(join(import.meta.dirname, "../pictures/node/vite.js")).href);
    await build({ root, configFile: false, logLevel: "silent", plugins: [composeTs({ pictures: picturesForBuild({ widths: [40, 80] }), ...options })], build: { emptyOutDir: true } });
  } finally {
    process.env.NODE_ENV = "test";
  }
};
beforeAll(async () => {
  root = await mkdtemp(join(import.meta.dirname, "fixture/.pictures-"));
  await cp(fixture("api/index.html"), join(root, "index.html"));
  for (const [name, text] of Object.entries(APP)) {
    await mkdir(join(root, name, ".."), { recursive: true });
    await writeFile(join(root, name), text);
  }
  await cp(SCENE, join(root, "src/photo.png"));
}, 60_000);
afterAll(() => rm(root, { recursive: true, force: true }));

const isThere = (file: string) => stat(join(root, file)).then(() => true, () => false);
/** In a program of its own, the way a host starts it: nothing of the test runner may help. Sends a photo, a photo for AVIF, and something broken. */
const upload = async (code: string, runtime = process.execPath) => {
  const file = join(root, "ask.mjs");
  await writeFile(file, `import { readFileSync } from "node:fs";
${code}
const send = async (bytes, ...more) => {
  const form = new FormData();
  form.append("photo", new File([bytes], "a.png"));
  for (const name of more) form.append(name, "yes");
  return (await ask(new Request("https://shop.test/api/avatar", { method: "POST", body: form, headers: { origin: "https://shop.test" } }))).json();
};
const photo = readFileSync(${JSON.stringify(SCENE)});
console.log(JSON.stringify([await send(photo), await send(photo, "avif"), await send(photo.subarray(0, 500)), await send(new Uint8Array(3_000_001))]));
process.exit();
`);
  return JSON.parse((await run(runtime, [file], { cwd: "/" })).stdout.trim().split("\n").at(-1)!);
};
const WEBP = [...Buffer.from("WEBP")];
const EXPECTED = [
  [{ width: 40, type: "image/webp", madeIn: "server", start: WEBP }, { width: 80, type: "image/webp", madeIn: "server", start: WEBP }],
  [{ width: 40, type: "image/avif", madeIn: "server", start: [...Buffer.from("avif")] }, { width: 80, type: "image/avif", madeIn: "server", start: [...Buffer.from("avif")] }],
  { refused: "broken" },
  { error: "This is too large." },
];

describe("an app with the package", () => {
  it("is told how to install it when it is missing", async () => {
    await expect(buildApp()).rejects.toThrow("compose-typescript-pictures is not installed. Run: npm install compose-typescript-pictures");
  }, 60_000);

  it("makes pictures while building, on its own server, and only loads what a page needs", async () => {
    await install();
    await buildApp();
    const names = await readdir(join(root, "dist/assets"));
    const html = await readFile(join(root, "dist/photo/index.html"), "utf8");
    for (const ending of ["avif", "webp"]) {
      const made = names.filter((name) => name.endsWith(`.${ending}`));
      expect(made).toHaveLength(2);
      for (const name of made) {
        expect(html).toContain(name);
        expect((await readImageInfo(new Blob([await readFile(join(root, "dist/assets", name))])))?.type).toBe(ending);
      }
    }
    // The encoder for browsers without WebP is there, and no page starts with it, not even the one with the upload.
    expect(names.filter((name) => name.endsWith(".wasm")).map((name) => name.replace(/-[\w-]{8}\.wasm$/, ""))).toEqual(["webp-write"]);
    for (const page of ["index.html", "photo/index.html", "upload/index.html"]) {
      const text = await readFile(join(root, "dist", page), "utf8");
      expect(text).not.toMatch(/webp-/);
      for (const name of names.filter((name) => name.endsWith(".js") && text.includes(name))) expect(await readFile(join(root, "dist/assets", name), "utf8"), name).not.toMatch(/write_picture|\.wasm|avif-write/);
    }
    for (const name of names.filter((name) => name.endsWith(".js"))) expect(await readFile(join(root, "dist/assets", name), "utf8"), name).not.toMatch(/avif-write|jpeg-read|maxWaiting/);

    expect(await upload(`import { handler as ask } from ${JSON.stringify(join(root, "dist-server/handler.mjs"))};`)).toEqual(EXPECTED);
  }, 90_000);

  it("takes its threads and codecs along to every host", async () => {
    await buildApp({ deployTo: "vercel" });
    // Vercel only has this folder.
    await cp(join(root, ".vercel/output/functions/_page.func"), join(root, "elsewhere"), { recursive: true });
    await rm(join(root, "dist-server"), { recursive: true });
    expect(await upload(`import { handler as ask } from ${JSON.stringify(join(root, "elsewhere/handler.mjs"))};`)).toEqual(EXPECTED);

    await buildApp({ deployTo: "netlify" });
    const file = join(root, ".netlify/v1/functions/compose-typescript.mjs");
    expect(await readFile(file, "utf8")).toContain('"includedFiles":["dist-server/pictures/**"]');
    expect(await upload(`import run from ${JSON.stringify(file)};\nconst ask = (request) => run(request, { ip: "1.2.3.4" });`)).toEqual(EXPECTED);

    await buildApp({ deployTo: "cloudflare" });
    const entry = await readFile(join(root, "dist-server/pictures/index.mjs"), "utf8");
    for (const name of ["webp-write", "webp-read", "jpeg-read", "jpeg-write", "avif-write"]) {
      expect(entry).toContain(`() => import("./codecs/${name}.wasm")`);
      expect(await isThere(`dist-server/pictures/codecs/${name}.wasm`)).toBe(true);
    }
    expect(entry).not.toContain("node/index.js");
  }, 90_000);

  it("leaves nothing in an app that does not use it", async () => {
    for (const name of ["src/pages/upload.ts", "src/api/avatar.ts", "src/server.ts"]) await rm(join(root, name));
    await writeFile(join(root, "src/pages/live.ts"), 'import { BasicText } from "compose-typescript";\nexport const rendering = "server";\nexport default () => BasicText("Live");\n');
    await buildApp();
    expect(await isThere("dist-server/handler.mjs")).toBe(true);
    expect(await isThere("dist-server/pictures")).toBe(false);
    expect((await readdir(join(root, "dist/assets"))).filter((name) => /wasm|webp-/.test(name))).toEqual([]);
  }, 60_000);
});

describe("picturesForUpload()", () => {
  const photo = async (): Promise<File> => new File([await readFile(SCENE)], "scene.png", { type: "image/png" });
  type Tools = Parameters<typeof createPicturesForUpload>[0];
  const asked: object[] = [];
  const tools = (more: Partial<Tools> = {}): Tools => ({
    writesWebp: async () => true, encodeWebp: async () => new Blob(["wasm"], { type: "image/webp" }),
    process: async (_file, { resize, format }) => { asked.push({ resize, format }); return { file: new File(["made"], "a", { type: `image/${format}` }) }; }, ...more,
  });

  it("uses processImage() for each width, and the encoder only where the browser has none", async () => {
    const make = createPicturesForUpload(tools());
    const { files, madeIn, reason } = await make(await photo(), { widths: [30, 90_000] });
    expect([madeIn, reason, files.length, files[0].name, files[0].type]).toEqual(["browser", "able", 2, "30.webp", "image/webp"]);
    expect(asked.splice(0)).toEqual([30, (await readImageInfo(await photo()))!.width].map((maxWidth) => ({ resize: { maxWidth }, format: "webp" })));
    const other = await createPicturesForUpload(tools({ writesWebp: async () => false }))(await photo(), { widths: [30], encodeOn: "browser" });
    expect(await other.files[0].text()).toBe("wasm");
    expect(asked.splice(0)).toEqual([{ resize: { maxWidth: 30 }, format: "png" }]);
  });

  it("sends the original when the browser fails or takes too long, and only with auto", async () => {
    const failing = createPicturesForUpload(tools({ process: async () => { throw new Error("no memory"); } }));
    const file = await photo();
    expect(await failing(file)).toEqual({ files: [file], madeIn: "server", reason: "failed" });
    await expect(failing(file, { encodeOn: "browser" })).rejects.toThrow("no memory");
    const slow = createPicturesForUpload(tools({ process: (_file, { signal }) => new Promise((_, reject) => signal!.addEventListener("abort", () => reject(signal!.reason))) }));
    expect(await slow(file, {}, { timeoutMillis: 20 })).toMatchObject({ files: [file], reason: "time" });
    const control = new AbortController();
    const given = slow(file, {}, { signal: control.signal });
    control.abort(new Error("gone"));
    await expect(given).rejects.toThrow("gone");
  });

  it("decides by what is certain", () => {
    const known = { pixels: 12_000_000, bytes: 4_000_000, formats: ["webp"], writesWebp: true } as const;
    expect(uploadPlace(known).place).toBe("browser");
    expect(uploadPlace({ ...known, encodeOn: "server" }).place).toBe("server");
    expect(uploadPlace({ ...known, formats: ["avif", "webp"] })).toEqual({ place: "server", reason: "format" });
    expect(uploadPlace({ ...known, deviceMemory: 2 })).toEqual({ place: "server", reason: "memory" });
    expect(uploadPlace({ ...known, bytes: 90_000, writesWebp: false })).toEqual({ place: "server", reason: "download" });
    expect(() => uploadPlace({ ...known, encodeOn: "browser", formats: ["avif"] })).toThrow("only WebP");
    expect(() => uploadPlace({ ...known, encodeOn: "client" as "browser" })).toThrow("encodeOn has to be");
  });
});
