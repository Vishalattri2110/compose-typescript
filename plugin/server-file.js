import { existsSync } from "node:fs";
import { join } from "node:path";

/** Stands for everything that runs on the server: the app, and src/server.ts if there is one. */
export const SERVER_BUNDLE = "virtual:compose-typescript/server-bundle";
/** The file with createServer(), or null in a project without one. */
export const serverFileOf = (root, entry) => {
  const file = join(root, entry);
  return existsSync(file) ? file : null;
};
