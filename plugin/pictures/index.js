import { join } from "node:path";
import { readPictureInfo } from "./picture-info.js";
import { checkPictureOptions, createSmallerPictures } from "./smaller-pictures.js";

const QUERY = /\?picture$/;

/**
 * `import hills from "./hills.jpg?picture"` gives what Image() needs: the address with the width and height of the file, and in a build with
 * an encoder also smaller ones. A plain import still gives only the address.
 */
export const pictureFiles = (options) => {
  checkPictureOptions(options);
  let makeSmaller = null;
  return {
    name: "compose-typescript:pictures",
    enforce: "pre",
    configResolved(config) {
      // While developing, the original does: nobody wants to wait for an encoder there.
      if (options && config.command === "build") makeSmaller = createSmallerPictures(options, join(config.root, "node_modules/.compose-typescript/pictures"));
    },
    async load(id) {
      if (!QUERY.test(id)) return null;
      const file = id.replace(QUERY, "");
      this.addWatchFile(file);
      const info = await readPictureInfo(file).catch((cause) => this.error(`${file} could not be read: ${cause.message}`));
      if (!info) this.error(`${file} is not a picture, or it does not say how large it is.`);
      if (info.type === "heic" && !makeSmaller) this.warn(`${file} is a HEIC, which most browsers cannot show. Turn it into a JPEG.`);

      const imports = [];
      /** Vite gives the address: with its folder, and a name that changes with the content. */
      const addressOf = (path, query = "") => `a${imports.push(`import a${imports.length} from ${JSON.stringify(path.replaceAll("\\", "/") + query)};`) - 1}`;
      const smaller = await makeSmaller?.(file, info);
      // One among several is not written into the page, because most browsers take another.
      const value = [`src: ${smaller ? addressOf(smaller.fallback, "?no-inline") : addressOf(file)}`, `width: ${info.width}`, `height: ${info.height}`];
      if (smaller) {
        const sources = smaller.sources.map(({ type, files }) =>
          `{ type: ${JSON.stringify(type)}, srcSet: ${files.map(({ file: path, width }, i) => `${addressOf(path, "?no-inline")} + ${JSON.stringify(` ${width}w${i < files.length - 1 ? ", " : ""}`)}`).join(" + ")} }`);
        // Right for a picture that is as wide as its file or the window. Image() takes another one from the app.
        value.push(`sizes: ${JSON.stringify(`(min-width: ${info.width}px) ${info.width}px, 100vw`)}`, `sources: [${sources.join(", ")}]`);
      }
      return { code: `${imports.join("\n")}\nexport default { ${value.join(", ")} };\n`, moduleSideEffects: false, moduleType: "js", map: null };
    },
  };
};
