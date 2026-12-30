import { PictureError } from "./picture-error.js";

const ascii = (bytes, at, length) => String.fromCharCode(...bytes.subarray(at, at + length));
const viewOf = (bytes) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

/** The orientation of an EXIF block, 1 to 8. Broken metadata only costs the metadata. */
const orientationOf = (exif) => {
  const tiff = ascii(exif, 0, 4) === "Exif" ? exif.subarray(6) : exif;
  if (tiff.length < 14) return 1;
  const view = viewOf(tiff);
  const little = ascii(tiff, 0, 2) === "II";
  const start = view.getUint32(4, little);
  if (start + 2 > tiff.length) return 1;
  for (let i = 0, at = start + 2; i < view.getUint16(start, little) && at + 12 <= tiff.length; i++, at += 12) {
    if (view.getUint16(at, little) !== 0x0112) continue;
    const value = view.getUint16(at + 8, little);
    return value >= 1 && value <= 8 ? value : 1;
  }
  return 1;
};

const moves = () => new PictureError("type", "The picture moves. A smaller one would stand still.");

const joined = (parts) => {
  const all = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
};

/** A photo sent in more steps than this was made to keep somebody busy. Real ones have about ten. */
const MOST_SCANS = 100;
/** Every step goes over all pixels again, however small it is in the file. */
const hasManyScans = (bytes, from) => {
  let scans = 0;
  for (let at = bytes.indexOf(0xff, from); at >= 0; at = bytes.indexOf(0xff, at + 1)) if (bytes[at + 1] === 0xda && ++scans > MOST_SCANS) return true;
  return false;
};

const readJpeg = (bytes) => {
  const view = viewOf(bytes);
  const profile = [];
  let [size, orientation, hasPixels] = [null, 1, false];
  for (let at = 2; at + 4 <= bytes.length;) {
    if (bytes[at] !== 0xff) break;
    const marker = bytes[at + 1];
    if (marker === 0xff) { at++; continue; }
    hasPixels = marker === 0xda;
    if (hasPixels || marker === 0xd9) break;
    const length = view.getUint16(at + 2);
    if (length < 2 || at + 2 + length > bytes.length) break;
    const part = bytes.subarray(at + 4, at + 2 + length);
    if (marker === 0xe1 && ascii(part, 0, 6) === "Exif\0\0") orientation = orientationOf(part);
    else if (marker === 0xe2 && ascii(part, 0, 11) === "ICC_PROFILE") profile[part[12]] = part.subarray(14);
    else if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker) && part.length > 5) size ??= { width: view.getUint16(at + 7), height: view.getUint16(at + 5), channels: part[5] };
    at += 2 + length;
  }
  if (!size || !hasPixels) return null;
  if (hasManyScans(bytes, 2)) throw new PictureError("broken", "The JPEG comes in more steps than any camera or program makes.");
  const parts = profile.filter(Boolean);
  // The profile of one for printing is about its inks, and they are gone by then.
  const { channels, ...pixels } = size;
  return { type: "jpeg", ...pixels, orientation, profile: parts.length && channels !== 4 ? joined(parts) : null };
};

const readPng = (bytes) => {
  if (bytes.length < 33) return null;
  const view = viewOf(bytes);
  for (let at = 8; at + 12 <= bytes.length;) {
    const name = ascii(bytes, at + 4, 4);
    if (name === "acTL") throw moves();
    if (name === "IDAT") break;
    at += 12 + view.getUint32(at);
  }
  return { type: "png", width: view.getUint32(16), height: view.getUint32(20), orientation: 1, profile: null };
};

const readWebp = (bytes) => {
  const view = viewOf(bytes);
  const found = { type: "webp", width: 0, height: 0, orientation: 1, profile: null };
  for (let at = 12; at + 8 <= bytes.length;) {
    const name = ascii(bytes, at, 4);
    const length = view.getUint32(at + 4, true);
    const part = bytes.subarray(at + 8, at + 8 + length);
    const bits = (from) => part[from] | (part[from + 1] << 8) | (part[from + 2] << 16);
    if (name === "VP8X" && part.length >= 10) {
      if (part[0] & 2) throw moves();
      Object.assign(found, { width: bits(4) + 1, height: bits(7) + 1 });
    } else if (name === "VP8 " && part.length >= 10 && !found.width) Object.assign(found, { width: bits(6) & 0x3fff, height: (bits(7) >> 8) & 0x3fff });
    else if (name === "VP8L" && part.length >= 5 && !found.width) Object.assign(found, { width: (bits(1) & 0x3fff) + 1, height: ((bits(2) >> 6) & 0x3fff) + 1 });
    else if (name === "ICCP") found.profile = part;
    else if (name === "EXIF") found.orientation = orientationOf(part);
    at += 8 + length + (length & 1);
  }
  return found.width ? found : null;
};

/**
 * What the file is, by its bytes and never by its name, and how many pixels it has, before anything is unpacked. `width` and `height` are
 * those of the stored pixels.
 */
export const readFile = (bytes) => {
  let found = null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8) found = readJpeg(bytes);
  else if (ascii(bytes, 0, 8) === "\x89PNG\r\n\x1a\n") found = readPng(bytes);
  else if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP") found = readWebp(bytes);
  else {
    const kind = /^GIF8/.test(ascii(bytes, 0, 4)) ? "GIF" : ascii(bytes, 4, 4) === "ftyp" ? (/avi[fs]/.test(ascii(bytes, 8, 24)) ? "AVIF" : "HEIC") : null;
    throw new PictureError("type", kind ? `The picture is a ${kind}. JPEG, PNG, and WebP can be read.` : "This is not a JPEG, PNG, or WebP picture.");
  }
  if (!found) throw new PictureError("broken", "The picture is not complete.");
  return found;
};
