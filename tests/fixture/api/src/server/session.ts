import { readFileSync } from "node:fs";
import { redirect } from "compose-typescript";
import { middleware, requestValueOf } from "compose-typescript/server";

// Something that a file does on its own, and that no browser can.
export const VERSION = readFileSync(process.argv[1] ?? "").length > 0 ? "password of the database" : "";
export const CurrentUser = requestValueOf<string | null>(() => null);

export const marks = middleware(async (_context, next) => {
  const answer = await next();
  answer.headers.set("X-Marked", "yes");
  return answer;
});
export const session = middleware({ on: ["/account/**", "/api/me"] }, (context, next) => {
  const user = context.cookies.get("user");
  if (!user) redirect("/sign-in");
  context.set(CurrentUser, user);
  return next();
});
