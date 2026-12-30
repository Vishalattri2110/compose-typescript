import { createServer, middleware } from "compose-typescript/server";

const secret = middleware({ on: ["/files/secret/**", "/api/files/secret/**"] }, () => new Response("Not for you", { status: 403 }));

export default createServer({ api: import.meta.glob("./api/**/*.ts"), middleware: [secret] });
