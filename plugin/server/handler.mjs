/** Pages made per request. Runs wherever Request and Response exist: Bun, Node, Deno, and edge runtimes. */
import app, { server } from "./app.mjs";
import { cardFiles, files as built } from "./files.mjs";

const files = { ...built, cardFiles };

/**
 * `clientAddress` is the IP address of the visitor, for limits. Only the host knows it. `readFile` gives the bytes of a file of the site, for the
 * pictures in share images. Without it they are asked for at the public address.
 */
export const handler = (request, { clientAddress = null, readFile } = {}) =>
  server ? server.handle(app, request, files, undefined, { clientAddress, readFile }) : app.handle(request, files, undefined, { clientAddress, readFile });
/** The shape that Bun and Cloudflare Workers expect. */
export default { fetch: (request) => handler(request) };
