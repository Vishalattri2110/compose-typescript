import { createHash, randomUUID } from "node:crypto";
import { access, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { basename, dirname, extname, join } from "node:path";
import { pictureInfoOf } from "./picture-info.js";

const WIDTHS = [480, 800, 1200, 1600, 2400];
const FORMATS = ["avif", "webp"];
const ENDINGS = { avif: "avif", webp: "webp", jpeg: "jpg", png: "png" };
/** A picture takes a lot of memory while it is made. An encoder with threads of its own knows better, and says so with `atOnce`. */
const AT_ONCE = 4;

export const checkPictureOptions = (options) => {
  if (options === undefined) return;
  const { encode, widths = WIDTHS, formats = FORMATS } = options ?? {};
  if (typeof encode !== "function") throw new Error("pictures needs encode: a function that makes a picture smaller. The package compose-typescript-pictures has one: picturesForBuild().");
  if (!Array.isArray(widths) || !widths.length || widths.some((width) => !(Number.isInteger(width) && width > 0))) throw new Error("pictures: widths has to be a list of whole numbers above 0.");
  if (!Array.isArray(formats) || !formats.length || formats.some((format) => !FORMATS.includes(format))) throw new Error(`pictures: formats has to be a list of ${FORMATS.map((f) => `"${f}"`).join(" and ")}.`);
};

/** Lets a few of them run, and the others wait. */
const createQueue = (limit) => {
  const waiting = [];
  let running = 0;
  return async (work) => {
    if (running >= limit) await new Promise((go) => waiting.push(go));
    else running++;
    try {
      return await work();
    } finally {
      if (waiting.length) waiting.shift()();
      else running--;
    }
  };
};

/**
 * Makes the sizes and formats of a picture with the encoder of the app, into files that Vite then takes like any other. They are kept, so the
 * bundle for the server gets the same ones, and the next build does not make them again.
 */
export const createSmallerPictures = ({ encode, widths = WIDTHS, formats = FORMATS }, folder) => {
  const inTurn = createQueue(encode.atOnce ?? AT_ONCE);
  const making = new Map();
  const isThere = (file) => access(file).then(() => true, () => false);

  const make = async (picture, target) => {
    const { file, width, format } = picture;
    const what = `encode() of the option pictures, for ${file} with a width of ${width} as ${format}`;
    let made;
    try {
      made = await encode(picture);
    } catch (cause) {
      throw new Error(`${what}, failed: ${cause?.message ?? cause}`, { cause });
    }
    const info = made instanceof Uint8Array ? await pictureInfoOf(new Blob([made])) : null;
    if (!info) throw new Error(`${what}, has to give back the bytes of a picture.`);
    if (info.type !== format || info.width !== width) throw new Error(`${what}, gave a ${info.type} with a width of ${info.width}.`);
    await mkdir(dirname(target), { recursive: true });
    // Never half a file under this name, also when two builds run at once.
    const draft = `${target}.${randomUUID()}`;
    await writeFile(draft, made);
    await rename(draft, target);
  };
  const smaller = async (picture, hash) => {
    const key = createHash("sha256").update(`${hash} ${picture.width} ${picture.format} ${encode}`).digest("hex").slice(0, 16);
    const target = join(folder, key, `${basename(picture.file, extname(picture.file)).replace(/[^\w-]+/g, "-")}-${picture.width}.${ENDINGS[picture.format]}`);
    if (!making.has(target)) making.set(target, inTurn(async () => (await isThere(target)) || make(picture, target)));
    await making.get(target);
    return target;
  };

  /** null for one that has to stay as it is: a drawing has every size already, and a moving picture would stand still. */
  return async (file, info) => {
    if (info.type === "svg" || info.type === "gif" || info.animated) return null;
    const content = await readFile(file);
    const hash = createHash("sha256").update(content).digest("hex");
    const largest = Math.min(info.width, Math.max(...widths));
    const all = [...new Set([...widths.filter((width) => width < largest), largest])].sort((a, b) => a - b);
    const pictureOf = (width, format) => smaller({ content, file, width, height: Math.max(1, Math.round((info.height * width) / info.width)), format }, hash);
    const sources = await Promise.all(formats.map(async (format) => ({ type: `image/${format}`, files: await Promise.all(all.map(async (width) => ({ file: await pictureOf(width, format), width }))) })));
    // For the few browsers without the new formats, and for whoever saves the picture.
    const isFine = largest === info.width && info.type !== "heic";
    return { sources, width: largest, fallback: isFine ? file : await pictureOf(largest, info.type === "png" || info.hasAlpha ? "png" : "jpeg") };
  };
};
