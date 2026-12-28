import { createServer } from "compose-typescript/server";
import { marks, session } from "./server/session.ts";

export default createServer({ api: import.meta.glob("./api/**/*.ts"), middleware: [marks, session] });
