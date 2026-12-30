import { stat } from "node:fs/promises";
import { join } from "node:path";
import { readPictureInfo } from "./picture-info.js";

const MAX_HINTS = 10;
/** Below that, a picture is not worth a line. */
const SMALL_BYTES = 100_000;
const LARGE_BYTES = 1_000_000;
/** Sharp screens have two dots or more for one of the page. Some room, because sizes never fit exactly. */
const DOTS = 2;
const ROOM = 1.25;

const sizeWords = (bytes) => (bytes < 1_000_000 ? `${Math.round(bytes / 1000)} kB` : `${(bytes / 1_000_000).toFixed(1)} MB`);
const plain = (text) => text.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
const attributesOf = (tag) => Object.fromEntries([...tag.matchAll(/\s([\w-]+)="([^"]*)"/g)].map(([, name, value]) => [name, plain(value)]));

/** "/a.jpg 400w, /b.jpg 800w". An address may have commas in it, but none at its end. */
export const readSrcSet = (srcSet) =>
  [...srcSet.matchAll(/([^\s,]\S*[^\s,]|[^\s,])(?:\s+([^\s,]+))?\s*(?:,|$)/g)].map(([, address, size = "1x"]) => ({ address, size }));

/** Every <img> with the <source> elements in front of it. The HTML was made here, so its tags are complete. */
const picturesIn = (html) => {
  const found = [];
  let sources = [];
  for (const [tag, name] of html.matchAll(/<(picture|source|img|video|audio)\b[^>]*>/g)) {
    if (name === "source") sources.push(attributesOf(tag));
    else if (name === "img") found.push({ ...attributesOf(tag), sources: sources.splice(0) });
    else sources = [];
  }
  return found;
};

/** Looks at the pictures of exported pages, together with their files, and says what makes a page slow. `isComplete`: no server has more files. */
export const createPictureHints = ({ outDir, base, isComplete }) => {
  const files = new Map();
  /** hint -> pages */
  const hints = new Map();

  /** undefined: from elsewhere. null: there is no such file. */
  const fileOf = async (address) => {
    if (!address.startsWith(base) || address.startsWith("//")) return undefined;
    const name = decodeURIComponent(address.slice(base.length).split(/[?#]/)[0]);
    if (!files.has(name)) {
      const file = join(outDir, name);
      files.set(name, stat(file).then(async ({ size }) => ({ name, bytes: size, info: await readPictureInfo(file).catch(() => null) }), () => null));
    }
    return files.get(name);
  };

  const hintsFor = async (picture) => {
    const said = [];
    const sets = [...picture.sources, picture].filter(({ srcset }) => srcset);
    for (const { srcset, sizes } of sets) {
      const listed = readSrcSet(srcset);
      const isByWidth = listed.some(({ size }) => size.endsWith("w"));
      const wrong = listed.find(({ size }) => !/^(\d+w|\d*\.?\d+x)$/.test(size));
      if (wrong) said.push(`srcSet says "${wrong.size}" after ${wrong.address}. It has to be a width such as 800w, or a sharpness such as 2x.`);
      else if (isByWidth && listed.some(({ size }) => size.endsWith("x"))) said.push(`srcSet of ${listed[0].address} has widths (800w) and sharpness (2x). Browsers want one of them.`);
      else if (isByWidth && !sizes) said.push(`srcSet of ${listed[0].address} needs sizes. Without it, browsers take a picture as wide as the window.`);
      for (const { address, size } of listed) {
        const file = await fileOf(address);
        if (file === null && isComplete) said.push(`srcSet names ${address}, which is not in the build.`);
        if (file?.info && file.info.type !== "svg" && size.endsWith("w") && file.info.width !== parseInt(size, 10)) said.push(`${file.name} is ${file.info.width} wide, and srcSet says ${size}.`);
      }
    }
    if (sets.length || !picture.src) return said;

    const file = await fileOf(picture.src);
    if (!file?.info || file.bytes < SMALL_BYTES || file.info.type === "svg") return said;
    const shown = Number(picture.width);
    const enough = Math.round(shown * DOTS);
    const what = `${file.name} has ${sizeWords(file.bytes)} and is ${file.info.width} × ${file.info.height}`;
    if (shown > 0 && file.info.width > enough * ROOM) said.push(`${what}, but no more than ${shown} wide on the page. ${enough} is enough, also for sharp screens.`);
    else if (file.bytes > LARGE_BYTES) said.push(`${what}. Make it smaller, or offer smaller ones with srcSet.`);
    return said;
  };

  return {
    async look(url, html) {
      for (const picture of picturesIn(html)) {
        for (const hint of await hintsFor(picture).catch(() => [])) {
          if (!hints.has(hint)) hints.set(hint, new Set());
          hints.get(hint).add(url);
        }
      }
    },
    lines() {
      const all = [...hints].map(([hint, pages]) => `  ${[...pages][0]}${pages.size > 1 ? ` and ${pages.size - 1} more` : ""}: ${hint}`);
      return all.length > MAX_HINTS ? [...all.slice(0, MAX_HINTS), `  and ${all.length - MAX_HINTS} more hints about pictures`] : all;
    },
  };
};
