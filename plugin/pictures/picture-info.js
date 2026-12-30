import { openAsBlob } from "node:fs";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const READER = fileURLToPath(new URL("../../src/image/read-image-info.ts", import.meta.url));

let reader;
/** The one that apps use for files of people. It is TypeScript, so Vite has to load it. */
const loadReader = () => (reader ??= import("vite").then(async ({ runnerImport }) => (await runnerImport(READER, { configFile: false, logLevel: "error" })).module.readImageInfo));

const NUMBER = /^\s*(\d+(?:\.\d+)?)(?:px)?\s*$/;
/** An SVG says its size, or only its proportions. */
const readSvg = (text) => {
  const root = /<svg\b(?:[^>"']|"[^"]*"|'[^']*')*>/i.exec(text)?.[0];
  if (!root) return null;
  const valueOf = (name) => new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(root)?.slice(1).find((v) => v !== undefined);
  const [width, height] = ["width", "height"].map((name) => Number(NUMBER.exec(valueOf(name) ?? "")?.[1] ?? 0));
  const [, , boxWidth = 0, boxHeight = 0] = (valueOf("viewBox") ?? "").trim().split(/[\s,]+/).map(Number);
  if (width && height) return { type: "svg", width, height };
  if (!(boxWidth > 0 && boxHeight > 0)) return null;
  if (width || height) return { type: "svg", width: width || (height * boxWidth) / boxHeight, height: height || (width * boxHeight) / boxWidth };
  return { type: "svg", width: boxWidth, height: boxHeight };
};
const rounded = (info) => info && { ...info, width: Math.round(info.width), height: Math.round(info.height) };

/** What is in these bytes: type, and the size as a browser shows it. null when it is no picture. */
export const pictureInfoOf = async (blob) => (await loadReader())(blob);

/** The same for a file, of which only the start is read. */
export const readPictureInfo = async (file) =>
  /\.svg$/i.test(file) ? rounded(readSvg(await readFile(file, "utf8"))) : pictureInfoOf(await openAsBlob(file));
