---
title: Signing in
description: Sessions that remember who is signed in, and passkeys instead of passwords.
---
Both need a [server part](/docs/server). The framework remembers who is signed in and checks passkeys. Where accounts are kept is up to you.

## Sessions

```ts src/server/auth.ts
import { createSessions } from "compose-typescript/server";
import { sessionStore } from "./database.ts";

export const sessions = createSessions<{ userId: string }>({ store: sessionStore });
```

```ts src/server.ts
import { createServer } from "compose-typescript/server";
import { sessions } from "./server/auth.ts";

export default createServer({ api: import.meta.glob("./api/**/*.ts"), middleware: [sessions.middleware] });
```

An action starts a session after it has checked the password, and `load()` knows who it is:

```ts src/pages/sign-in.ts
import { formAction, redirect } from "compose-typescript";
import { createRateLimiter } from "compose-typescript/server";
import { accounts } from "../server/accounts.ts";
import { sessions } from "../server/auth.ts";

const account = { initial: { email: "", password: "" } };
const attempts = createRateLimiter({ max: 8, perSeconds: 600 });

export const actions = {
  signIn: formAction(account, async ({ email, password }, context) => {
    if (attempts.take(context.clientAddress)) return { errors: { "": "Too many attempts. Try again in a few minutes." } };
    const user = await accounts.check(email, password);
    if (!user) return { errors: { "": "The email address or the password is wrong." } };
    await sessions.start(context, { userId: user.id });
    redirect("/account");
  }),
};
```

```ts src/pages/account.ts
import { redirect, type PageProps, type ServerLoadContext } from "compose-typescript";
import { Text } from "compose-typescript/ui";
import { sessions } from "../server/auth.ts";

export const rendering = "server";
export const load = ({ get }: ServerLoadContext) => ({ userId: (get(sessions.current) ?? redirect("/sign-in")).userId });

const AccountPage = ({ data }: PageProps<typeof load>) => Text(`Signed in as ${data.userId}`, { as: "h1" });
export default AccountPage;
```

- `sessions.end(context)` signs out.
- Somebody who does not come back for 30 days is signed out. `maxAgeSeconds` changes that.
- For many pages at once, ask in [middleware](/docs/server#middleware) after `sessions.middleware`.
- When people sign out, also call `clearStoredState()` in the browser, so [what was kept there](/docs/state#for-good) is gone, and what they have typed on the pages of this visit. With a service worker, call `clearStoredData()` too.
- Put [`rateLimit`](/docs/server) in front of the addresses where people sign in: it slows down guessing, and every question for a passkey is a row in your store for five minutes.
- A new password does not sign out other devices. Keep a number with the account, put it into the session, and raise it with the password. A session with an older number is not valid anymore: check that in your middleware.

The browser gets a random number in a cookie that scripts cannot read. The store gets a hash of it, so a copy of your database lets nobody in.

### The store

It is a table with a key, a text, and a time. This one is for SQLite in Bun:

```ts src/server/database.ts
import { type SessionStore } from "compose-typescript/server";
import { database } from "./connection.ts";

export const sessionStore: SessionStore = {
  read: (key) => {
    const row = database.query("SELECT data, expires_at FROM sessions WHERE key = ?").get(key);
    return row && { data: JSON.parse(row.data), expiresAt: row.expires_at };
  },
  write: (key, { data, expiresAt }) => {
    database.query("INSERT OR REPLACE INTO sessions (key, data, expires_at) VALUES (?, ?, ?)").run(key, JSON.stringify(data), expiresAt);
  },
  delete: (key) => { database.query("DELETE FROM sessions WHERE key = ?").run(key); },
};
```

Delete rows whose time is over now and then. `createMemorySessionStore()` is for trying things out: everybody is signed out when the program starts again.

## Passkeys

With a passkey, people sign in with a fingerprint, a face, or the code of their device. There is no password to forget or to steal, and it does not work on a copy of your site. On Android this is what Credential Manager does.

The server needs one file:

```ts src/api/passkeys.ts
import { passkeyRoute } from "compose-typescript/server";
import { accounts } from "../server/accounts.ts";
import { sessions } from "../server/auth.ts";
import { sessionStore } from "../server/database.ts";

export default passkeyRoute({
  site: "Shop",
  store: sessionStore,
  find: accounts.findPasskey,
  list: accounts.passkeysOf,
  save: accounts.addPasskey,
  setCounter: accounts.setPasskeyCounter,
  currentUser: async ({ get }) => {
    const session = get(sessions.current);
    return session && (await accounts.find(session.userId));
  },
  onSignIn: (context, userId) => sessions.start(context, { userId }),
});
```

In the browser, two functions talk to it:

```ts
import { LocalRouter, mutableStateOf, remember, rememberCoroutineScope } from "compose-typescript";
import { PasskeyError, signInWithPasskey } from "compose-typescript/passkeys";
import { Button, Text } from "compose-typescript/ui";

const PasskeyButton = () => {
  const router = LocalRouter.current;
  const scope = rememberCoroutineScope();
  const problem = remember(() => mutableStateOf(""));
  Button({ onClick: () => scope.launch(async () => {
    try {
      await signInWithPasskey("/api/passkeys");
      router.navigate(router.href("/account"));
    } catch (error) {
      const isCancelled = error instanceof PasskeyError && error.problem === "cancelled";
      problem.value = isCancelled ? "" : "That did not work. Please use your password.";
    }
  }) }, () => Text("Sign in with a passkey"));
  if (problem.value) Text(problem.value, { as: "p" });
};
```

- `addPasskey("/api/passkeys")` makes one for whoever is signed in. Offer it on the account page. `canUsePasskeys()` says whether this device can hold one.
- `signInWithPasskey` asks for no name. With `{ fromSuggestions: true }`, passkeys appear among the suggestions of a field with `autocomplete="username webauthn"`.
- To stay on the page, call `router.refresh()`, which gets its data again.
- A user has an `id` that never changes and says nothing about them, and a `name` that they recognize, such as their email address.

> A passkey belongs to a domain. One that was made on `shop.example.com` does not work on `example.com`, unless you set `domain: "example.com"` before anybody makes one. Everything needs https, except on localhost. Behind a proxy, set `ORIGIN`, or no passkey fits.

### With a server of your own

`createPasskeys` from `compose-typescript/passkeys/server` checks passkeys in a server that does not come from this framework, such as one with Hono or Express. The browser side stays the same.

The package is TypeScript. Bun reads it as it is. Node does not read TypeScript from `node_modules`, so bundle your server first, for example with Vite or esbuild.

```ts
import { createPasskeys, PasskeyRefused } from "compose-typescript/passkeys/server";
import { accounts } from "../server/accounts.ts";
import { questions, signedIn, startSession } from "../server/own.ts";

const passkeys = createPasskeys({
  site: "Shop", find: accounts.findPasskey, list: accounts.passkeysOf, save: accounts.addPasskey, setCounter: accounts.setPasskeyCounter,
});

/** Answers POST /api/passkeys. */
export const answer = async (request: Request): Promise<Response> => {
  const headers = new Headers();
  try {
    const result = await passkeys.answer(await request.json(), {
      origin: "https://shop.example.com",
      user: await signedIn(request),
      keep: (question, seconds) => questions.keep(headers, question, seconds),
      take: () => questions.take(request),
      onSignIn: (userId) => startSession(headers, userId),
    });
    return Response.json(result, { headers });
  } catch (error) {
    if (error instanceof PasskeyRefused) return new Response(null, { status: 403 });
    throw error;
  }
};
```

`keep` and `take` hold a text between asking and answering: on your server, under a random number that the browser gets in a cookie. `take` gives it back once.

> Keep another way to sign in, for people who lose their device.
