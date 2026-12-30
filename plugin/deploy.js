import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join, relative } from "node:path";
import { picturesForCloudflare, usesPicturesPackage } from "./pictures/pictures-package.js";

const HOSTS = ["vercel", "netlify", "cloudflare"];
const json = (value) => `${JSON.stringify(value, null, 2)}\n`;
/** As it has to be in an import. */
const importPath = (from, to) => {
  const path = relative(dirname(from), to).replaceAll("\\", "/");
  return path.startsWith(".") ? path : `./${path}`;
};
const write = async (file, content) => {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, content);
};

/** https://vercel.com/docs/build-output-api: a folder with files and functions, which is taken as it is. */
const forVercel = async ({ root, outDir, serverDir, assetsDir }) => {
  const output = join(root, ".vercel/output");
  // Not the whole folder: next to it is which project this is.
  await rm(output, { recursive: true, force: true });
  await cp(outDir, join(output, "static"), { recursive: true });
  const folder = join(output, "functions/_page.func");
  await cp(serverDir, folder, { recursive: true });
  await write(join(folder, "vercel.mjs"), `import { handler } from "./handler.mjs";
import { sendResponse, toRequest } from "./node-http.mjs";

export default async (req, res) => {
  const { request, abort } = toRequest(req, { origin: process.env.ORIGIN ?? \`https://\${req.headers["x-forwarded-host"] ?? req.headers.host}\` });
  // Vercel writes this header itself, whatever the visitor sends.
  await sendResponse(await handler(request, { clientAddress: req.headers["x-real-ip"] ?? null }), res, abort);
};
`);
  await write(join(folder, "package.json"), json({ type: "module" }));
  await write(join(folder, ".vc-config.json"), json({ runtime: "nodejs22.x", handler: "vercel.mjs", launcherType: "Nodejs", shouldAddHelpers: false, supportsResponseStreaming: true }));
  await write(join(output, "config.json"), json({
    version: 3,
    routes: [
      { src: `/${assetsDir}/.+`, headers: { "cache-control": "public, max-age=31536000, immutable" }, continue: true },
      { handle: "filesystem" },
      { src: "/.*", dest: "/_page" },
    ],
  }));
  return ".vercel/output";
};

/** https://docs.netlify.com/build/frameworks/frameworks-api: functions that a build has made. Netlify publishes the files itself. */
const forNetlify = async ({ root, serverDir }) => {
  const file = join(root, ".netlify/v1/functions/compose-typescript.mjs");
  const config = { path: "/*", preferStatic: true };
  // A thread and the codecs are found by their address, and not by an import that Netlify would follow.
  if (await usesPicturesPackage(serverDir)) config.includedFiles = [`${relative(root, serverDir).replaceAll("\\", "/")}/pictures/**`];
  await write(file, `import { handler } from "${importPath(file, join(serverDir, "handler.mjs"))}";

export default (request, context) => handler(request, { clientAddress: context.ip ?? null });
export const config = ${JSON.stringify(config)};
`);
  return ".netlify/v1/functions";
};

/** https://developers.cloudflare.com/workers/static-assets: files, and a program for everything else. */
const forCloudflare = async ({ root, outDir, serverDir }) => {
  await write(join(serverDir, "worker.mjs"), `import { handler } from "./handler.mjs";

const readFrom = (assets, origin) => async (address) => {
  const answer = await assets.fetch(new URL(address, origin));
  if (!answer.ok) throw new Error(\`HTTP \${answer.status}\`);
  return new Uint8Array(await answer.arrayBuffer());
};
export default {
  fetch: (request, env) => handler(request, {
    clientAddress: request.headers.get("cf-connecting-ip"), ...(env?.ASSETS && { readFile: readFrom(env.ASSETS, new URL(request.url).origin) }),
  }),
};
`);
  await picturesForCloudflare(serverDir, root);
  const own = await readFile(join(root, "package.json"), "utf8").then(JSON.parse, () => ({}));
  const file = join(serverDir, "wrangler.json");
  await write(file, json({
    name: String(own.name ?? basename(root)).replace(/^@[^/]+\//, "").toLowerCase().replace(/[^a-z0-9-]+/g, "-"),
    main: "worker.mjs", compatibility_date: "2026-08-04",
    // Only then the modules of Node are there, such as the one that unpacks fonts.
    ...(/from ?"node:/.test(await readFile(join(serverDir, "app.mjs"), "utf8")) && { compatibility_flags: ["nodejs_compat"] }),
    // Without it, /about is sent on to /about/.
    assets: { binding: "ASSETS", directory: relative(serverDir, outDir).replaceAll("\\", "/"), html_handling: "drop-trailing-slash" },
  }));
  return relative(root, file).replaceAll("\\", "/");
};

export const checkDeployTo = (deployTo) => {
  if (deployTo !== undefined && !HOSTS.includes(deployTo)) throw new Error(`deployTo has to be ${HOSTS.map((h) => `"${h}"`).join(", ")}, and not "${deployTo}".`);
};

/** Puts what the build has made into the form that a host expects. */
export const writeDeployment = async (deployTo, config, { outDir, serverDir, hasServer }) => {
  if (!deployTo) return;
  if (!hasServer) {
    config.logger.warn(`  deployTo: "${deployTo}" was not needed. Every page is a file, so publish the folder ${relative(config.root, outDir)}.`);
    return;
  }
  if (config.base !== "/") throw new Error(`deployTo: "${deployTo}" works for a site of its own, and not for one in the folder ${config.base}.`);
  const write = { vercel: forVercel, netlify: forNetlify, cloudflare: forCloudflare }[deployTo];
  const where = await write({ root: config.root, outDir, serverDir, assetsDir: config.build.assetsDir });
  config.logger.info(`  ${deployTo}  ${where}`);
};
