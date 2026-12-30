import { el } from "../panel/elements.ts";
import type { Size } from "./sizes.ts";

export interface PageFrame {
  /** With its name above, and room for the page as large as it is drawn. */
  readonly element: HTMLElement;
  readonly frame: HTMLIFrameElement;
  readonly page: Window & typeof globalThis;
  open(href: string): void;
  resize(size: Size & { zoom: number }, name: string): void;
}

/**
 * A frame of the same origin may do what the page may do. Browsers only want to hear it for some things, and complain in the console about
 * names that they do not know.
 */
const PERMISSIONS = ["autoplay", "camera", "clipboard-read", "clipboard-write", "display-capture", "encrypted-media", "fullscreen", "gamepad", "geolocation", "gyroscope",
  "accelerometer", "magnetometer", "microphone", "midi", "payment", "picture-in-picture", "publickey-credentials-create", "publickey-credentials-get", "screen-wake-lock", "web-share", "xr-spatial-tracking"];
const permissions = (): string => {
  const { featurePolicy } = document as unknown as { featurePolicy?: { features(): string[] } };
  const known = featurePolicy?.features();
  return PERMISSIONS.filter((name) => known?.includes(name)).join("; ");
};

/** @param onLoad After every document, also one that this window must not look into. */
export const createPageFrame = (label: string, onLoad: () => void): PageFrame => {
  const frame = el("iframe", { title: label });
  frame.allow = permissions();
  // Older than the names above. Chrome complains when it is there as well.
  if (!frame.allow) frame.allowFullscreen = true;
  const caption = el("p", { class: "caption" });
  const box = el("div", { class: "box" }, frame);
  const element = el("div", { class: "spot" }, caption, box);
  let isOpened = false;
  // The empty document that every frame starts with counts as loaded too.
  frame.addEventListener("load", () => { if (isOpened) onLoad(); });
  return {
    element, frame,
    get page() { return frame.contentWindow as Window & typeof globalThis; },
    open(href) {
      isOpened = true;
      // Not with `src`: a browser may refuse a frame with the address of the page around it. This also makes no entry in the history.
      frame.contentWindow!.location.replace(href);
    },
    resize({ width, height, zoom }, name) {
      frame.style.width = `${width}px`;
      frame.style.height = `${height}px`;
      frame.style.transform = zoom === 1 ? "" : `scale(${zoom})`;
      box.style.width = `${width * zoom}px`;
      box.style.height = `${height * zoom}px`;
      caption.textContent = name;
    },
  };
};
