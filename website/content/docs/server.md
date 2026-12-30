---
title: API routes and middleware
description: Answers in JSON next to the pages, and code that runs before every request, for example to see who is signed in.
---
A project can have a part that only runs on the server. It begins in `src/server.ts`. When that file is there, `vite build` writes the program in `dist-server`, and the dev server runs it too. See [Pages per request](/docs/rendering#pages-per-request) for how to start it.

```ts src/server.ts
import { createServer } from "compose-typescript/server";
import { session } from "./server/session.ts";

export default createServer({
  api: import.meta.glob("./api/**/*.ts"),
  middleware: [session],
});
```

`src/server.ts`, `src/server/`, and `src/api/` never get into the browser. A page may import them for its `load()` and its `actions`. If a composable uses something from there, the build fails and says where.

## API routes

`src/api/notes/[id].ts` answers at `/api/notes/7`.

```ts src/api/notes/[id].ts
import { notFound } from "compose-typescript";
import { apiRoute } from "compose-typescript/server";
import { notes } from "../../server/notes.ts";

const readNote = (sent: unknown) => {
  const { text } = (sent ?? {}) as { text?: unknown };
  return typeof text === "string" && text.length < 1000 ? { text } : undefined;
};

export default apiRoute({
  get: async ({ params }) => (await notes.find(params.id)) ?? notFound(),
  put: async ({ params, readBody }) => notes.save(params.id, await readBody(readNote)),
  delete: ({ params }) => notes.remove(params.id),
});
```

| What a function gives back | Answer |
|---|---|
| a value | 200, as JSON |
| nothing | 204 |
| a `Response` | goes out as it is |
| `notFound()` | 404 |
| an error | 500. What went wrong is only in the log |

- The functions get `params`, `request`, `cookies`, `signal`, and `response`, whose status and headers you can set.
- `src/api/files/[...path].ts` answers at `/api/files/a/b` with `params.path` as `"a/b"`, but not at `/api/files`. See [what is checked in it](/docs/pages#the-rest-of-an-address).
- `readBody()` takes a function as above, or a schema of Zod, Valibot, or ArkType. What does not fit is answered with 422, and with a schema also with the errors by path. Use one of them always, because anyone can send anything.
- `readForm()` gives the form that was sent, also one with files. `request.formData()` would read it whatever size it has.
- A body may have 1 MB. For more: `apiRoute({ ... }, { maxBytes: 5_000_000 })`.
- For types in the browser, keep them in a file that both sides import, and call the route with the [network client](/docs/networking).

A form of a page does not need a route. [The page can take it itself](/docs/forms#sent-to-the-page-itself).

## Middleware

It runs before a page or a route, and gives back the answer.

```ts src/server/session.ts
import { redirect } from "compose-typescript";
import { middleware, requestValueOf } from "compose-typescript/server";
import { sessions, type User } from "./sessions.ts";

export const CurrentUser = requestValueOf<User | null>(() => null);

export const session = middleware({ on: ["/account/**", "/api/account/**"] }, async ({ cookies, set }, next) => {
  const user = await sessions.find(cookies.get("session"));
  if (!user) redirect("/sign-in");
  set(CurrentUser, user);
  return next();
});
```

`requestValueOf` is like `compositionLocalOf`: a value with a default, here for one request. `load()`, actions, and routes read it with `get`.

```ts src/pages/account.ts
import { type PageProps, type ServerLoadContext } from "compose-typescript";
import { Text } from "compose-typescript/ui";
import { CurrentUser } from "../server/session.ts";

export const rendering = "server";
export const load = ({ get }: ServerLoadContext) => ({ name: get(CurrentUser)?.name ?? "" });

const AccountPage = ({ data }: PageProps<typeof load>) => Text(`Hello, ${data.name}`, { as: "h1" });
export default AccountPage;
```

- `/account/**` is `/account` and everything below it, in every language. `/shops/*` is one part. Without `on` it runs everywhere. A pattern can also name a part of what a page such as `/docs/[...slug]` answers: `/docs/internal/**`.
- They run in the order of the list. What comes after `next()` runs on the way back, for example `answer.headers.set(...)`.
- Without `next()`, middleware decides alone: with `redirect()`, `notFound()`, or a `Response`. For a route, `redirect()` becomes 401, because a program cannot do anything with a page.
- Set cookies before `next()`.

> Middleware only sees what reaches the server. Pages that are exported or made in the browser come from the host as files, so it cannot protect them. The build fails when `on` includes such a page.

## Limits

`rateLimit` refuses visitors who ask too often, with status 429.

```ts src/server.ts
import { createServer, rateLimit } from "compose-typescript/server";

export default createServer({
  api: import.meta.glob("./api/**/*.ts"),
  middleware: [rateLimit({ on: "/api/**", max: 100, perSeconds: 60 })],
});
```

For a single form, such as signing in, a limiter can answer in the form itself:

```ts src/pages/sign-in.ts
import { formAction } from "compose-typescript";
import { createRateLimiter } from "compose-typescript/server";

const attempts = createRateLimiter({ max: 8, perSeconds: 600 });
const account = { initial: { email: "", password: "" } };

export const actions = {
  signIn: formAction(account, async ({ email }, { clientAddress }) => {
    if (attempts.take(clientAddress)) return { errors: { "": "Too many attempts. Try again in a few minutes." } };
    return { errors: { "": `Nobody is called ${email}.` } };
  }),
};
```

`clientAddress` is the IP address of the visitor. `load()`, actions, routes, and middleware have it.

> Behind a proxy or a load balancer, every request seems to come from there. Say how many of them there are, with `TRUST_PROXY=1`, and nobody else can choose an address. It counts in the memory of one program, so several of them count on their own.

## What a page may load

`contentSecurityPolicy` tells browsers to run only the scripts of this site. If somebody gets a script into a page, it does nothing.

```ts src/server.ts
import { contentSecurityPolicy, createServer } from "compose-typescript/server";

export default createServer({
  middleware: [contentSecurityPolicy({ "img-src": ["'self'", "https://images.example.com"], "connect-src": ["'self'", "https://api.example.com"] })],
});
```

- Without anything in it, a page can only load from its own site. What you name replaces the default for that kind.
- The framework gives its own scripts a number that is new every time. For one of yours, `get(ScriptNonce)` in `load()` has it.
- Exported pages get their headers from your host, so set the policy there.
- It is off in the dev server. Try the site with `vite preview` after a build.

> A page in a shared cache is the same for everyone, and so is its number. Leave out `cacheControl` on pages that need this protection.

## Other websites

A page of another website can make a browser send a request here, with the cookies of your visitor. So the server refuses everything but reading when it comes from elsewhere. Programs that are no browser, such as the one behind a webhook, are let through, and they have no cookies of your visitors. Check their signature yourself.

`apiRoute({ ... }, { crossSite: true })` opens a route for pages of other websites. They then come without cookies and without `Authorization`.

Behind a proxy the server has to know its own address, so set `ORIGIN`.

> `src/server.ts` and what it imports runs once during the build as well, to read the pages. Open a database at the first request, and not at the top of a file.
