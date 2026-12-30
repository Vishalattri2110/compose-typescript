const IMPORT = /\bfrom\s+"([^"]+)"|\bimport\(\s*"([^"]+)"/g;
/** Files of the website, and things from the internet. */
const NEEDS_MORE = /\bpublicUrl\b|\bfetch\(|\bimport\.meta\b|\?url"/;

/** true for an example that runs in the playground: it only needs the framework, and says what to show. */
export const standsAlone = (code: string): boolean =>
  code.includes("export default") && !NEEDS_MORE.test(code) && [...code.matchAll(IMPORT)].every(([, from, loaded]) => /^compose-typescript(?:\/|$)/.test(from ?? loaded));
