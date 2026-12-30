import type { Start } from "./messages.ts";

/**
 * The page in the frame. It is loaded from a blob, so it does not even know the address of the page around it. The policy takes away
 * every connection: a program can show something, and send nothing to anybody. Scripts are free, because running them is what this is for.
 */
const POLICY = [
  "default-src 'none'", "script-src 'unsafe-inline' blob:", "style-src 'unsafe-inline'", "img-src data: blob:", "media-src data: blob:", "font-src data: blob:",
  "form-action 'none'", "base-uri 'none'",
].join("; ");

/**
 * The program imports this. A browser fetches everything that a program imports before it runs the first line of it, so this is the
 * moment to say: no more code from here on. All code of the program has a guard in its loops then, and it cannot add some without.
 */
const LAST_CODE = `const policy = document.createElement("meta");
policy.httpEquiv = "Content-Security-Policy";
policy.content = "script-src 'none'";
document.head.append(policy);`;
export const programFiles = (code: string): Start["files"] => [[["#program"], `${code}\nimport "#last-code";`], [["#last-code"], LAST_CODE]];

/** Makes an address for each file, and lets the program find them by name. The rest is in frame/start.ts. */
const LOADER = `addEventListener("message", (event) => {
  if (event.source !== parent) return;
  const [port] = event.ports, urls = {};
  for (const [names, code] of event.data.files) {
    const url = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
    for (const name of names) urls[name] = url;
  }
  const map = document.createElement("script");
  map.type = "importmap";
  map.textContent = JSON.stringify({ imports: urls });
  document.head.append(map);
  import("#start").then(({ start }) => start(port, event.data, urls)).catch((error) => port.postMessage({ kind: "error", message: String(error) }));
}, { once: true });`;

export const FRAME_DOCUMENT = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${POLICY}">` +
  `<meta name="viewport" content="width=device-width, initial-scale=1"><title>Result</title>` +
  `<style>:root{color-scheme:light dark}:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}#root{padding:16px;font-family:system-ui,sans-serif}</style></head>` +
  `<body><script>${LOADER}</script></body></html>`;
