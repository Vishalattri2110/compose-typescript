// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildApp as createApp } from "../src/app/create-app.ts";
import {
  Rules, Element, Form, formAction, notFound, redirect, rememberPageForm, type LoadContext, type PageFormDefinition, type ServerLoadContext, type SubmitResult,
} from "../src/framework.ts";
import { readSentValues, toFormData } from "../src/forms/sent-values.ts";
import { Text, TextField } from "../src/ui/index.ts";

const SITE = "https://shop.test";
const files = { template: "<html><head></head><body><div id=\"app\"></div></body></html>", pages: {}, texts: {}, lazy: {} };

interface Contact { email: string; password: string; count: number; agreed: boolean; tags: string[]; phones: { number: string }[] }
const contact: PageFormDefinition<Contact> = {
  initial: { email: "", password: "", count: 1, agreed: false, tags: [], phones: [{ number: "" }] },
  rules: { email: [Rules.required("Fill this in."), Rules.email("Not an address.")] },
};
type Handler = (values: Contact, context: ServerLoadContext) => SubmitResult | undefined | void | Promise<SubmitResult | undefined | void>;
const appWith = (handler: Handler, more: object = {}, definition: object = {}) => {
  const Page = ({ data }: { data?: unknown }) => {
    const form = rememberPageForm("send", { ...contact, ...definition });
    Text(`data ${JSON.stringify(data ?? null)} problem ${form.error}`, { as: "p" });
    Form({ state: form, label: "Contact" }, () => {
      TextField({ label: "Email", ...form.field("email") });
      TextField({ label: "Password", ...form.field("password") });
    });
  };
  return createApp({
    rendering: "server", i18n: { locales: ["en", "id"] },
    pages: { "./pages/contact.ts": { default: Page, actions: { send: formAction({ ...contact, ...definition }, handler) }, ...more }, "./pages/404.ts": { default: () => Text("Nothing here") }, "./pages/plain.ts": { default: () => Text("plain") } },
    error: () => Text("Our error screen"),
  });
};
const send = (app: ReturnType<typeof appWith>, fields: Record<string, string | string[]> | FormData, { headers = {}, path = "/contact", ...init }: RequestInit & { headers?: Record<string, string>; path?: string } = {}) => {
  const data = fields instanceof FormData ? fields : new FormData();
  if (!(fields instanceof FormData)) {
    data.set("$action", "send");
    for (const [name, values] of Object.entries(fields)) for (const value of [values].flat()) data.append(name, value);
  }
  return app.handle(new Request(SITE + path, { method: "POST", body: data, ...init, headers: { "sec-fetch-site": "same-origin", ...headers } }), files, () => {});
};
const JSON_ANSWER = { Accept: "application/json" };
afterEach(() => { vi.restoreAllMocks(); });

describe("a form that a browser sends by itself", () => {
  it("gives the action values of the right kinds, and nothing that the form does not have", async () => {
    const handler = vi.fn<Handler>();
    const answer = await send(appWith(handler), {
      email: "a@b.co", password: "x", count: "12", agreed: "on", tags: ["a", "b"], "phones.0.number": "1\r\n2", "phones.1.number": "3", isAdmin: "true", "__proto__.isAdmin": "true",
    });
    expect(handler.mock.calls[0][0]).toEqual({ email: "a@b.co", password: "x", count: 12, agreed: true, tags: ["a", "b"], phones: [{ number: "1\n2" }, { number: "3" }] });
    // Loading the page again must not send the form again.
    expect([answer.status, answer.headers.get("location"), answer.headers.get("cache-control")]).toEqual([303, "/contact", "private, no-cache"]);
  });

  it("comes back with its errors and what was typed, but without the password", async () => {
    const handler = vi.fn<Handler>();
    const answer = await send(appWith(handler), { email: "nobody", password: "secret-1" });
    const html = await answer.text();
    expect(handler).not.toHaveBeenCalled();
    expect(answer.status).toBe(422);
    expect(html).toContain("Not an address.");
    expect(html).toMatch(/<input[^>]*value="nobody"/);
    expect(html).toMatch(/aria-invalid="true"/);
    expect(html).not.toContain("secret-1");
    // For the browser that takes over the page.
    expect(JSON.parse(/<script id="compose-typescript-data"[^>]*>(.*?)<\/script>/.exec(html)![1]).form).toMatchObject({ action: "send", errors: { email: "Not an address." }, values: { password: "" } });
  });

  it("shows what only the server knows, at a field and about the whole form", async () => {
    const html = await (await send(appWith(() => ({ errors: { email: "This one is taken.", "": "Try later." } })), { email: "a@b.co" })).text();
    expect(html).toContain("This one is taken.");
    expect(html).toContain("problem Try later.");
  });

  it("goes where the action says, with its cookies and in the language of the page", async () => {
    const answer = await send(appWith((_, { cookies }) => { cookies.set("sent", "1"); redirect("/thanks"); }), { email: "a@b.co" }, { path: "/id/contact" });
    expect([answer.status, answer.headers.get("location")]).toEqual([303, "/id/thanks"]);
    expect(answer.headers.getSetCookie()[0]).toContain("sent=1");
  });

  it("shows the page for what is not there, and the error screen when the action fails", async () => {
    const missing = await send(appWith(() => notFound()), { email: "a@b.co" });
    expect([missing.status, (await missing.text()).includes("Nothing here")]).toEqual([404, true]);
    const failed = await send(appWith(() => { throw new Error("the password of the database"); }), { email: "a@b.co" });
    const html = await failed.text();
    expect([failed.status, html.includes("Our error screen"), html.includes("database")]).toEqual([500, true, false]);
  });

  it("asks rules that have to wait, and hands over what a schema makes of the values", async () => {
    const handler = vi.fn<Handler>();
    const app = appWith(handler, {}, {
      rules: { email: Rules.async(async (email: string) => (email === "taken@b.co" ? "This one is taken." : null)) },
      schema: { "~standard": { version: 1, vendor: "test", validate: async (values: any) => ({ value: { ...values, email: values.email.toUpperCase() } }) } },
    });
    expect(await (await send(app, { email: "taken@b.co" })).text()).toContain("This one is taken.");
    await send(app, { email: "a@b.co" });
    expect(handler.mock.calls.map(([values]) => values.email)).toEqual(["A@B.CO"]);
  });

  it("can have messages in the language of the page", async () => {
    const action = formAction(({ locale }: Pick<LoadContext, "locale">) => ({ ...contact, rules: { email: Rules.required(locale === "id" ? "Isi dulu." : "Fill this in.") } }), () => {});
    expect(await (await send(appWith(() => {}, { actions: { send: action } }), {}, { path: "/id/contact" })).text()).toContain("Isi dulu.");
  });
});

describe("a form that the page sends", () => {
  it("gets only what it needs to know", async () => {
    const wrong = await send(appWith(() => {}), { email: "nobody", password: "secret-1" }, { headers: JSON_ANSWER });
    expect([wrong.status, await wrong.json()]).toEqual([422, { errors: { email: "Not an address." } }]);
    const right = await send(appWith(() => {}), { email: "a@b.co" }, { headers: JSON_ANSWER });
    expect([right.status, await right.json()]).toEqual([200, {}]);
    const elsewhere = await send(appWith(() => redirect("/thanks")), { email: "a@b.co" }, { headers: JSON_ANSWER });
    expect([elsewhere.status, await elsewhere.json()]).toEqual([200, { redirect: "/thanks" }]);
    const failed = await send(appWith(() => { throw new Error("secret"); }), { email: "a@b.co" }, { headers: JSON_ANSWER });
    expect([failed.status, await failed.text()]).toEqual([500, "{}"]);
  });
});

describe("what is not taken", () => {
  const handler = vi.fn<Handler>();
  const statusOf = async (...args: Parameters<typeof send> extends [unknown, ...infer Rest] ? Rest : never) => (await send(appWith(handler), ...args)).status;
  const right = { email: "a@b.co" };

  it("a form from another website", async () => {
    for (const from of ["cross-site", "same-site"]) expect(await statusOf(right, { headers: { "sec-fetch-site": from } }), from).toBe(403);
    const old = (headers: Record<string, string>) => {
      const data = new FormData();
      data.set("$action", "send");
      data.set("email", "a@b.co");
      return appWith(handler).handle(new Request(`${SITE}/contact`, { method: "POST", body: data, headers }), files, () => {});
    };
    for (const origin of ["https://evil.test", "null", "http://shop.test"]) expect((await old({ origin })).status, origin).toBe(403);
    expect(handler).not.toHaveBeenCalled();
    expect((await old({ origin: SITE })).status).toBe(303);
    handler.mockClear();
  });

  it("another kind of body, an unknown form, and pages without one", async () => {
    expect(await statusOf(right, { body: "{}", headers: { "content-type": "application/json" } })).toBe(415);
    expect(await statusOf(right, { body: "nonsense", headers: { "content-type": "multipart/form-data; boundary=x" } })).toBe(400);
    for (const name of ["other", "constructor", "__proto__"]) {
      const data = new FormData();
      data.set("$action", name);
      expect(await statusOf(data), name).toBe(400);
    }
    expect(await statusOf(right, { path: "/plain" })).toBe(405);
    expect(await statusOf(right, { path: "/contact/data.json" })).toBe(405);
    expect(await statusOf(right, { path: "/missing" })).toBe(405);
    expect((await appWith(handler).handle(new Request(`${SITE}/contact`, { method: "PUT", body: "x" }), files)).status).toBe(405);
    expect(handler).not.toHaveBeenCalled();
  });

  it("more than the form may have, also when nobody says how much it is", async () => {
    const app = appWith(handler, {}, { maxBytes: 2000 });
    expect((await send(app, { email: "a@b.co", password: "x".repeat(3000) })).status).toBe(413);
    const endless = new ReadableStream<Uint8Array>({ pull: (to) => to.enqueue(new Uint8Array(1000)) });
    expect((await send(app, right, { body: endless, duplex: "half", headers: { "content-type": "application/x-www-form-urlencoded" } } as object)).status).toBe(413);
    expect(handler).not.toHaveBeenCalled();
    expect((await send(app, { email: "a@b.co" })).status).toBe(303);
  });

  it("a build with a form on a finished page", async () => {
    const app = createApp({ pages: { "./pages/contact.ts": { default: () => Element("p"), actions: { send: formAction(contact, () => {}) } } } });
    await expect(app.listRoutes()).rejects.toThrow('./pages/contact.ts has actions, but is not made per request');
  });
});

describe("values on their way", () => {
  it("arrive as they left, whoever sends the form", () => {
    const picture = new File(["abc"], "a.png", { type: "image/png" });
    const values = { name: "Å\nb", size: 1.5, on: true, off: false, none: null, empty: "", list: ["a", "b"], nothing: [], address: { city: "X" }, phones: [{ number: "1" }, { number: "2" }], picture };
    const initial = { name: "", size: 0, on: false, off: true, none: null, empty: "", list: [] as string[], nothing: [], address: { city: "" }, phones: [] as { number: string }[], picture: null as File | null };
    const read = readSentValues(toFormData("send", values), initial);
    expect(read).toMatchObject({ ...values, picture: expect.any(File) });
    expect(read.picture!.name).toBe("a.png");
  });

  it("are of the kind that the form begins with, whatever is sent", () => {
    const data = new FormData();
    for (const [name, value] of [["count", "many"], ["name", new File(["x"], "x")], ["list.0.a", "1"], ["list.99999999.a", "2"], ["address", "text"]] as [string, string | File][]) data.append(name, value as string);
    expect(readSentValues(data, { count: 1, name: "n", list: [{ a: 0 }], address: { city: "c" } })).toEqual({ count: NaN, name: "n", list: [{ a: 1 }, { a: 2 }], address: { city: "c" } });
  });

  it("an empty number is not zero, so it can be asked for", async () => {
    const answer = await send(appWith(() => {}, {}, { rules: { count: Rules.required("How many?") } }), { count: "" }, { headers: JSON_ANSWER });
    expect(await answer.json()).toEqual({ errors: { count: "How many?" } });
  });
});

it("a form with very many items does not keep the server busy", async () => {
  const handler = vi.fn<Handler>();
  const fields = new URLSearchParams({ $action: "send", email: "a@b.co" });
  for (let i = 0; i < 30_000; i++) fields.append("tags", "a");
  for (let i = 0; i < 5000; i++) fields.append(`phones.${i}.number`, "1");
  const start = performance.now();
  expect((await send(appWith(handler), {}, { body: fields })).status).toBe(303);
  expect(handler.mock.calls[0][0].tags).toHaveLength(30_000);
  // It took a minute when every item was looked up in a new list of all of them.
  expect(performance.now() - start).toBeLessThan(5000);
});
