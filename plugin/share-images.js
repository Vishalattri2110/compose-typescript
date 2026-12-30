import { createHash, randomBytes } from "node:crypto";
import { access, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve, sep } from "node:path";

/**
 * Signs the addresses of the cards that a server draws. A new one with every build means that an address from before no longer works, which only
 * matters to somebody who kept it. Who does not want that sets SHARE_IMAGE_KEY while building.
 */
export const shareKeyOf = () => process.env.SHARE_IMAGE_KEY || randomBytes(32).toString("hex");

/** What a card can show. */
const SHOWN = /\.(png|jpe?g|woff2?|ttf|otf)$/i;
/**
 * Pictures and fonts that only cards use, for a server that draws them later. They are in no page, so they must not become public. As a module they
 * also come along to hosts without files. Returns the line for files.mjs that leads there.
 */
export const writeCardFiles = async (config, bundle, dir, isDrawing) => {
  const { assetsDir, outDir } = config.build;
  const isPublic = (name) => access(join(resolve(config.root, outDir), assetsDir, name)).then(() => true, () => false);
  const found = {};
  for (const name of isDrawing ? await readdir(join(bundle, assetsDir)).catch(() => []) : []) {
    if (SHOWN.test(name) && !(await isPublic(name))) found[`${config.base}${assetsDir}/${name}`] = (await readFile(join(bundle, assetsDir, name))).toString("base64");
  }
  if (!Object.keys(found).length) return "export const cardFiles = undefined;\n";
  await writeFile(join(dir, "card-files.mjs"), `export default ${JSON.stringify(found)};\n`);
  return 'export const cardFiles = () => import("./card-files.mjs").then((found) => found.default);\n';
};

/** Draws the cards of exported pages. One that cannot be drawn costs the picture, and not the build. */
export const createShareImages = (config, app, bundle) => {
  const outDir = resolve(config.root, config.build.outDir);
  const failed = [];
  let count = 0;

  const readBuilt = async (address) => {
    const name = address.split(/[?#]/)[0];
    if (!name.startsWith(config.base) || name.startsWith("//")) throw new Error("it is not a file of this site");
    // What only a card shows is not among the files of the site.
    for (const folder of [outDir, bundle]) {
      const file = resolve(folder, `./${decodeURIComponent(name.slice(config.base.length))}`);
      if (!file.startsWith(folder + sep)) throw new Error("it is not a file of this site");
      const content = await readFile(file).catch(() => null);
      if (content) return new Uint8Array(content);
    }
    throw new Error("there is no such file in the build");
  };

  return {
    /** What the head of the page says about it, or null. */
    async make(url, payload) {
      let made;
      try {
        made = await app.drawShareImage(url, payload, readBuilt);
      } catch (error) {
        failed.push({ url, why: (error?.message ?? String(error)).replace(/^Share image: /, "") });
        return null;
      }
      if (!made) return null;
      count++;
      const { picture, width, height } = made;
      // The same picture on several pages is one file.
      const name = `${config.build.assetsDir}/share-image-${createHash("sha256").update(picture).digest("hex").slice(0, 8)}.png`;
      await mkdir(join(outDir, config.build.assetsDir), { recursive: true });
      await writeFile(join(outDir, name), picture);
      return { src: `/${name}`, width, height };
    },
    report() {
      const { warn, info } = config.logger;
      if (count) info(`  share images  ${count}`);
      if (count && !app.siteUrl) warn("  SHARE IMAGES ARE NOT USED: createApp() needs site: { url: \"https://...\" }, because other websites only take a full address.");
      if (!failed.length) return;
      warn(`\n  ${failed.length === 1 ? "A SHARE IMAGE IS" : `${failed.length} SHARE IMAGES ARE`} MISSING. The build goes on without:`);
      for (const { url, why } of failed) warn(`    ${url}: ${why}`);
      warn("");
    },
  };
};
