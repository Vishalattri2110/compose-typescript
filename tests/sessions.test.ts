// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp as createApp } from "../src/app/create-app.ts";
import { type ServerLoadContext } from "../src/framework.ts";
import { buildServer as createServer } from "../src/server/create-server.ts";
import { apiRoute, createMemorySessionStore, createSessions, passkeyRoute, type SessionStore, type StoredPasskey } from "../src/server/index.ts";
import { fromBase64Url, sha256, toBase64Url } from "../src/passkeys/server/bytes.ts";
import { readEcSignature } from "../src/passkeys/server/passkey-checks.ts";
import { Text } from "../src/ui/index.ts";
import { deferred } from "./deferred.ts";

const files = { template: '<html><head></head><body><div id="app"></div></body></html>', pages: {}, texts: {}, lazy: {} };
const DAY = 24 * 60 * 60 * 1000;
interface Data { userId: string }
type Kept = Map<string, { data: unknown; expiresAt: number }>;
const watched = (): { store: SessionStore; kept: Kept } => {
  const kept: Kept = new Map();
  return { kept, store: { read: async (key) => kept.get(key) ?? null, write: async (key, value) => void kept.set(key, structuredClone(value)), delete: async (key) => void kept.delete(key) } };
};

/** A browser that keeps its cookies. */
class Browser {
  readonly cookies = new Map<string, string>();
  lastSet: string[] = [];
  readonly errors: string[] = [];
  constructor(private readonly server: ReturnType<typeof createServer>, private readonly origin = "https://shop.test") {}
  async ask(path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Response> {
    const cookie = [...this.cookies].map(([name, value]) => `${name}=${value}`).join("; ");
    const answer = await this.server.handle(app, new Request(this.origin + path, {
      method: body === undefined ? "GET" : "POST", body: body === undefined ? undefined : JSON.stringify(body),
      headers: { cookie, "content-type": "application/json", ...headers },
    }), files, (error) => void this.errors.push(String(error)));
    this.lastSet = answer.headers.getSetCookie();
    for (const text of this.lastSet) {
      const [, name, value] = /^([^=]+)=([^;]*)/.exec(text)!;
      if (/Max-Age=0/.test(text)) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
    return answer;
  }
  who = async () => (await this.ask("/api/me")).json();
}
const app = createApp({ rendering: "server", pages: { "./pages/index.ts": { default: () => Text("x") } } });
const passkeys = new Map<string, StoredPasskey>();
const setUp = (store: SessionStore, options: { maxAgeSeconds?: number } = {}) => {
  const sessions = createSessions<Data>({ store, ...options });
  const server = createServer({
    middleware: [sessions.middleware],
    api: {
      "./api/me.ts": { default: apiRoute({ get: ({ get }) => get(sessions.current)?.userId ?? null }) },
      "./api/in.ts": { default: apiRoute({ post: async (context) => { await sessions.start(context, { userId: String(await context.readBody()) }); } }) },
      "./api/out.ts": { default: apiRoute({ post: (context) => sessions.end(context) }) },
      "./api/passkeys.ts": {
        default: passkeyRoute({
          site: "Shop", store, find: (id) => passkeys.get(id) ?? null, list: (userId) => [...passkeys.values()].filter((p) => p.userId === userId),
          save: (passkey) => void passkeys.set(passkey.id, passkey), setCounter: (id, counter) => { passkeys.get(id)!.counter = counter; },
          currentUser: ({ get }) => { const id = get(sessions.current)?.userId; return id ? { id, name: `${id}@shop.test` } : null; },
          onSignIn: (context, userId) => sessions.start(context, { userId }),
        }),
      },
    },
  });
  return { server, sessions };
};
beforeEach(() => passkeys.clear());
afterEach(() => { vi.useRealTimers(); });

describe("createSessions()", () => {
  it("knows who has signed in, until they sign out", async () => {
    const { store, kept } = watched();
    const browser = new Browser(setUp(store).server);
    expect(await browser.who()).toBeNull();
    await browser.ask("/api/in", "ana");
    expect(browser.lastSet[0]).toMatch(/^__Host-session=[\w-]{43}; Path=\/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax$/);
    expect([await browser.who(), kept.size]).toEqual(["ana", 1]);
    const old = new Map(browser.cookies);
    await browser.ask("/api/out", null);
    expect([await browser.who(), kept.size, browser.cookies.size]).toEqual([null, 0, 0]);
    // A copy of the cookie is worth nothing afterwards.
    for (const [name, value] of old) browser.cookies.set(name, value);
    expect(await browser.who()).toBeNull();
  });

  it("does not keep what is in the cookie, so a copy of the store lets nobody in", async () => {
    const { store, kept } = watched();
    const browser = new Browser(setUp(store).server);
    await browser.ask("/api/in", "ana");
    const token = browser.cookies.get("__Host-session")!;
    const key = [...kept.keys()][0];
    expect(key).not.toContain(token);
    for (const guess of [key, key.replace("session:", "")]) {
      browser.cookies.set("__Host-session", guess);
      expect(await browser.who()).toBeNull();
    }
  });

  it("takes a new number for every sign-in, so nobody can prepare one", async () => {
    const { store, kept } = watched();
    const browser = new Browser(setUp(store).server);
    await browser.ask("/api/in", "ana");
    const before = browser.cookies.get("__Host-session");
    await browser.ask("/api/in", "budi");
    expect(browser.cookies.get("__Host-session")).not.toBe(before);
    expect([await browser.who(), kept.size]).toEqual(["budi", 1]);
  });

  it("ends after a while without a visit, and goes on for those who come back", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const { store } = watched();
    const browser = new Browser(setUp(store).server);
    await browser.ask("/api/in", "ana");
    vi.setSystemTime(Date.now() + 10 * DAY);
    await browser.who();
    expect(browser.lastSet).toEqual([]);
    vi.setSystemTime(Date.now() + 10 * DAY);
    expect([await browser.who(), browser.lastSet.length]).toEqual(["ana", 1]);
    vi.setSystemTime(Date.now() + 29 * DAY);
    expect(await browser.who()).toBe("ana");
    vi.setSystemTime(Date.now() + 31 * DAY);
    expect(await browser.who()).toBeNull();
  });

  it("does not come back when another request renews it while somebody signs out", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const { store, kept } = watched();
    let slow: Promise<void> | null = null;
    const { server } = setUp({ ...store, write: async (key, value) => { const wait = slow; slow = null; await wait; return store.write(key, value); } }, { maxAgeSeconds: 100 });
    const browser = new Browser(server);
    await browser.ask("/api/in", "ana");
    vi.setSystemTime(Date.now() + 60_000);
    const cookies = new Map(browser.cookies);
    const written = deferred<void>();
    slow = written.promise;
    const renewing = browser.ask("/api/me");
    await vi.waitFor(() => expect(slow).toBeNull());
    await browser.ask("/api/out", null);
    written.resolve();
    await renewing;
    expect(kept.size).toBe(0);
    for (const [name, value] of cookies) browser.cookies.set(name, value);
    expect(await browser.who()).toBeNull();
  });

  it("has a cookie that works on localhost, and does not mind a strange one", async () => {
    const browser = new Browser(setUp(createMemorySessionStore()).server, "http://localhost:5173");
    await browser.ask("/api/in", "ana");
    expect(browser.lastSet[0]).toMatch(/^session=[^;]+; Path=\/; Max-Age=\d+; HttpOnly; SameSite=Lax$/);
    expect(await browser.who()).toBe("ana");
    for (const strange of ["", "x", "%00", "a".repeat(5000), "../../etc"]) {
      browser.cookies.set("session", strange);
      expect(await browser.who(), strange.slice(0, 9)).toBeNull();
    }
  });

  it("says so when its middleware is missing, instead of letting everybody be nobody", async () => {
    const sessions = createSessions<Data>({ store: createMemorySessionStore() });
    const server = createServer({ api: { "./api/me.ts": { default: apiRoute({ get: ({ get }) => get(sessions.current) }) } } });
    const browser = new Browser(server);
    expect((await browser.ask("/api/me")).status).toBe(500);
    expect(browser.errors[0]).toContain("Add sessions.middleware");
  });
});

/** A device, made of WebCrypto. Every part can be told to lie. */
class Device {
  counter = 0;
  private constructor(readonly id: Uint8Array<ArrayBuffer>, private readonly keys: CryptoKeyPair, readonly algorithm: -7 | -257) {}
  static async make(algorithm: -7 | -257 = -7) {
    const keys = await crypto.subtle.generateKey(algorithm === -7 ? { name: "ECDSA", namedCurve: "P-256" } : { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) }, true, ["sign", "verify"]);
    return new Device(crypto.getRandomValues(new Uint8Array(20)), keys as CryptoKeyPair, algorithm);
  }
  private async data({ domain = "shop.test", flags = 5, withId = false }) {
    const head = new Uint8Array(withId ? 55 + this.id.length : 37);
    head.set(await sha256(new TextEncoder().encode(domain)));
    head[32] = flags;
    new DataView(head.buffer).setUint32(33, this.counter);
    if (withId) { head[54] = this.id.length; head.set(this.id, 55); }
    return head;
  }
  private client = (type: string, challenge: string, more: object) => new TextEncoder().encode(JSON.stringify({ type, challenge, origin: "https://shop.test", crossOrigin: false, ...more }));
  async create({ challenge }: { challenge: string }, { client = {}, ...lie }: { client?: object; domain?: string; flags?: number } = {}) {
    return {
      step: "add", id: toBase64Url(this.id), clientDataJSON: toBase64Url(this.client("webauthn.create", challenge, client)), authenticatorData: toBase64Url(await this.data({ ...lie, withId: true })),
      publicKey: toBase64Url(new Uint8Array(await crypto.subtle.exportKey("spki", this.keys.publicKey))), algorithm: this.algorithm,
    };
  }
  async sign({ challenge }: { challenge: string }, { client = {}, user = "ana", ...lie }: { client?: object; user?: string; domain?: string; flags?: number } = {}) {
    const [said, data] = [this.client("webauthn.get", challenge, client), await this.data(lie)];
    const message = new Uint8Array([...data, ...(await sha256(said))]);
    const raw = new Uint8Array(await crypto.subtle.sign(this.algorithm === -7 ? { name: "ECDSA", hash: "SHA-256" } : "RSASSA-PKCS1-v1_5", this.keys.privateKey, message));
    return {
      step: "sign-in", id: toBase64Url(this.id), clientDataJSON: toBase64Url(said), authenticatorData: toBase64Url(data),
      signature: toBase64Url(this.algorithm === -7 ? toDer(raw) : raw), userHandle: toBase64Url(new TextEncoder().encode(user)),
    };
  }
}
const toDer = (raw: Uint8Array): Uint8Array<ArrayBuffer> => {
  const number = (part: Uint8Array) => {
    const digits = [...part.subarray(part.findIndex((byte) => byte !== 0))];
    if (digits[0] & 0x80) digits.unshift(0);
    return [2, digits.length, ...digits];
  };
  const body = [...number(raw.subarray(0, 32)), ...number(raw.subarray(32))];
  return new Uint8Array([0x30, body.length, ...body]);
};

describe("passkeyRoute()", () => {
  const begin = async (algorithm: -7 | -257 = -7) => {
    const { store, kept } = watched();
    const { server } = setUp(store);
    const browser = new Browser(server);
    const device = await Device.make(algorithm);
    const step = async (body: object) => browser.ask("/api/passkeys", body);
    const options = async (name: string) => (await step({ step: name })).json();
    const add = async () => { await browser.ask("/api/in", "ana"); return step(await device.create(await options("add-options"))); };
    return { browser, device, step, options, add, kept, server };
  };

  it.each([-7, -257] as const)("adds a passkey and signs in with it, algorithm %i", async (algorithm) => {
    const { browser, device, step, options, add } = await begin(algorithm);
    expect((await add()).status).toBe(200);
    await browser.ask("/api/out", null);
    expect(await browser.who()).toBeNull();
    const asked = await options("sign-in-options");
    expect(asked).toMatchObject({ rpId: "shop.test", userVerification: "required" });
    expect((await step(await device.sign(asked))).status).toBe(200);
    expect(await browser.who()).toBe("ana");
  });

  it("does not take the number of a question for a session", async () => {
    const { browser, options } = await begin();
    await options("sign-in-options");
    browser.cookies.set("__Host-session", browser.cookies.get("__Host-passkey")!);
    expect(await browser.who()).toBeNull();
  });

  it("lets only somebody who is signed in add one, and only for themselves", async () => {
    const { browser, device, step, options } = await begin();
    expect((await step({ step: "add-options" })).status).toBe(403);
    await browser.ask("/api/in", "ana");
    const asked = await options("add-options");
    await browser.ask("/api/in", "budi");
    expect((await step(await device.create(asked))).status).toBe(403);
    expect(passkeys.size).toBe(0);
  });

  it("names the passkeys that are there, and takes none twice", async () => {
    const { device, step, options, add } = await begin();
    await add();
    const asked = await options("add-options");
    expect(asked.excludeCredentials).toEqual([{ type: "public-key", id: toBase64Url(device.id) }]);
    expect((await step(await device.create(asked))).status).toBe(403);
  });

  it.each([
    ["another website", { client: { origin: "https://evil.test" } }], ["a frame in another website", { client: { crossOrigin: true } }], ["another question", { client: { challenge: "AAAA" } }],
    ["the wrong purpose", { client: { type: "webauthn.create" } }], ["the key of another domain", { domain: "evil.test" }], ["nobody being there", { flags: 4 }], ["nobody being recognized", { flags: 1 }], ["another person", { user: "budi" }],
  ])("refuses to sign in with %s", async (_, lie) => {
    const { browser, device, step, options, add } = await begin();
    await add();
    await browser.ask("/api/out", null);
    expect((await step(await device.sign(await options("sign-in-options"), lie))).status).toBe(403);
    expect(await browser.who()).toBeNull();
  });

  it("refuses a signature of another key, one that was changed, and an unknown passkey", async () => {
    const { browser, device, step, options, add } = await begin();
    await add();
    await browser.ask("/api/out", null);
    const other = await Device.make();
    const wrong = [
      async () => ({ ...(await other.sign(await options("sign-in-options"))), id: toBase64Url(device.id) }),
      async () => other.sign(await options("sign-in-options")),
      async () => { const sent = await device.sign(await options("sign-in-options")); const data = fromBase64Url(sent.authenticatorData)!; data[36] = 9; return { ...sent, authenticatorData: toBase64Url(data) }; },
      async () => ({ ...(await device.sign(await options("sign-in-options"))), signature: "AA" }),
      async () => ({ ...(await device.sign(await options("sign-in-options"))), signature: 7, id: null }),
    ];
    for (const make of wrong) expect((await step(await make())).status).toBe(403);
    expect(await browser.who()).toBeNull();
  });

  it("takes every answer once, not for long, and only from the browser that asked", async () => {
    const { browser, device, step, options, add, server } = await begin();
    await add();
    const sent = await device.sign(await options("sign-in-options"));
    const waiting = new Map(browser.cookies);
    expect((await new Browser(server).ask("/api/passkeys", sent)).status).toBe(403);
    expect((await step(sent)).status).toBe(200);
    for (const [name, value] of waiting) browser.cookies.set(name, value);
    expect((await step(sent)).status).toBe(403);
    vi.useFakeTimers({ toFake: ["Date"] });
    const late = await device.sign(await options("sign-in-options"));
    vi.setSystemTime(Date.now() + 6 * 60_000);
    expect((await step(late)).status).toBe(403);
  });

  it("notices a copy of a device that counts", async () => {
    const { device, step, options, add } = await begin();
    await add();
    device.counter = 5;
    expect((await step(await device.sign(await options("sign-in-options")))).status).toBe(200);
    expect(passkeys.get(toBase64Url(device.id))!.counter).toBe(5);
    expect((await step(await device.sign(await options("sign-in-options")))).status).toBe(403);
  });

  it("does not know other steps", async () => {
    const { step } = await begin();
    for (const body of [{}, { step: "constructor" }, { step: "__proto__" }, [], null]) expect((await step(body as object)).status).toBe(403);
  });
});

describe("readEcSignature()", () => {
  it("reads numbers of every length, and nothing else", () => {
    const short = new Uint8Array(64).fill(0);
    short[31] = 5; short[40] = 200;
    const der = toDer(short);
    expect(readEcSignature(der)).toEqual(short);
    for (const wrong of [der.slice(0, -1), new Uint8Array([...der, 0]), new Uint8Array(0), new Uint8Array([0x30, 2, 2, 0]), new Uint8Array([0x31, ...der.slice(1)])]) expect(readEcSignature(wrong)).toBeNull();
  });
});

it("load() knows who is signed in", async () => {
  const seen: unknown[] = [];
  const sessions = createSessions<Data>({ store: createMemorySessionStore() });
  const pages = createApp({ rendering: "server", pages: { "./pages/index.ts": { default: () => Text("x"), load: ({ get }: ServerLoadContext) => { seen.push(get(sessions.current)); } } } });
  await createServer({ middleware: [sessions.middleware] }).handle(pages, new Request("https://shop.test/"), files);
  expect(seen).toEqual([null]);
});
