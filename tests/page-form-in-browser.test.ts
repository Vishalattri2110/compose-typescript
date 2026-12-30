import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushSync, Form, formAction, rememberPageForm, renderComposable, Rules, type Composition, type PageForm } from "../src/framework.ts";
import type { PagePayload } from "../src/router/page.ts";
import { RouterHost } from "../src/router/router-host.ts";
import { AppRouter } from "../src/router/router.ts";
import { buildRoutes, matchRoute } from "../src/router/routes.ts";
import { Button, Text, TextField } from "../src/ui/index.ts";

const i18n = { locales: ["en"] };
interface Name { name: string }
const definition = (name = "") => ({ initial: { name }, rules: { name: Rules.required("A name, please.") } });
let app: Composition | undefined;
let form: PageForm<Name>;
let router: AppRouter;
const fetched = vi.fn<() => Promise<PagePayload>>();
const sent = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
const answer = (body: object, status = 200) => sent.mockResolvedValueOnce(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));

const show = (payload: PagePayload, failed?: string) => {
  const Page = ({ data }: { data: string }) => {
    form = rememberPageForm("save", definition(data), { failed });
    Text(`data ${data}`, { as: "h1" });
    Form({ state: form, label: "Name" }, () => {
      TextField({ label: "Name", ...form.field("name") });
      if (form.error) Text(form.error, { as: "strong" });
      Button({ type: "submit" }, () => Text("Save"));
    });
  };
  const routes = buildRoutes({
    "./pages/index.ts": { default: Page, load: true, actions: true }, "./pages/thanks.ts": { default: () => Text("Thank you", { as: "h1" }) },
  }, "server");
  router = new AppRouter({ routes, i18n, fetchPayload: fetched }, matchRoute(routes, "/", i18n), payload);
  const box = document.body.appendChild(document.createElement("div"));
  app = renderComposable(box, () => RouterHost(router, (page) => page()));
};
const $ = <E extends Element = HTMLInputElement>(selector: string) => document.querySelector<E>(selector)!;
const settle = async () => { await new Promise((done) => setTimeout(done)); flushSync(); };

beforeEach(() => {
  history.replaceState(null, "", "/");
  vi.stubGlobal("scrollTo", vi.fn());
  vi.stubGlobal("fetch", sent);
});
afterEach(() => {
  app?.dispose();
  document.body.innerHTML = "";
  sent.mockReset();
  fetched.mockReset();
  vi.unstubAllGlobals();
});

describe("rememberPageForm", () => {
  it("is a form that the browser could send by itself", () => {
    show({ status: 200, data: "" });
    expect([$("form").getAttribute("method"), $("form").getAttribute("enctype"), $("input[type=hidden]").name, $("input[type=hidden]").value]).toEqual(["post", "multipart/form-data", "$action", "save"]);
    expect($("input[name=name]")).not.toBeNull();
  });

  it("is sent to this site, whatever the address looks like", async () => {
    history.replaceState(null, "", `${location.origin}//evil.test/sign-in?a=1`);
    show({ status: 200, data: "" });
    form.set("name", "x");
    answer({ errors: { name: "Taken." } }, 422);
    await form.submit();
    expect(new URL(String(sent.mock.calls[0][0]), location.href).origin).toBe(location.origin);
  });

  it("begins with what the page came back with", () => {
    show({ status: 200, data: "", form: { action: "save", values: { name: "x" }, errors: { name: "Taken.", "": "Look again." } } });
    expect([$("input[name=name]").value, $("strong").textContent]).toEqual(["x", "Look again."]);
    expect(document.body.textContent).toContain("Taken.");
    form.set("name", "y");
    expect([form.errors, form.error]).toEqual([{}, null]);
  });

  it("does not take the errors of another form of the page", () => {
    show({ status: 200, data: "", form: { action: "other", values: { name: "x" }, errors: { name: "Taken." } } });
    expect([$("input[name=name]").value, document.body.textContent!.includes("Taken.")]).toEqual(["", false]);
  });

  it("asks the server only when nothing is wrong, and shows what it says", async () => {
    show({ status: 200, data: "" });
    expect(await form.submit()).toBe(false);
    expect(sent).not.toHaveBeenCalled();
    form.set("name", "x");
    answer({ errors: { name: "Taken." } }, 422);
    expect(await form.submit()).toBe(false);
    flushSync();
    expect(document.body.textContent).toContain("Taken.");
    const [url, { method, body }] = sent.mock.calls[0];
    expect([url, method, Object.fromEntries(body as FormData)]).toEqual([`${location.origin}/`, "POST", { $action: "save", name: "x" }]);
  });

  it("gets the data of the page again, and begins anew with it", async () => {
    show({ status: 200, data: "old" });
    form.set("name", "typed");
    answer({});
    fetched.mockResolvedValueOnce({ status: 200, data: "new" });
    expect(await form.submit()).toBe(true);
    await settle();
    expect(document.querySelector("h1")!.textContent).toBe("data new");
    expect([form.values, form.isChanged]).toEqual([{ name: "new" }, false]);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("goes where the action says, and nobody asks about changes", async () => {
    show({ status: 200, data: "" });
    const guard = vi.fn();
    router.addGuard((_href, proceed) => { guard(form.isChanged); proceed(); });
    form.set("name", "x");
    answer({ redirect: "/thanks" });
    await form.submit();
    await settle();
    expect([location.pathname, document.querySelector("h1")!.textContent]).toEqual(["/thanks", "Thank you"]);
    expect(guard).toHaveBeenCalledWith(false);
  });

  it("keeps what was typed when asked to, but no secret, and nothing once the server has it", async () => {
    let kept: ReturnType<typeof router.entries.saveable.performSave> = {};
    const secret = { initial: { name: "", password: "", pin: "" }, except: ["pin"] as const };
    let own: PageForm<{ name: string; password: string; pin: string }>;
    const routes = buildRoutes({ "./pages/index.ts": { default: () => { own = rememberPageForm("save", secret, { saveable: true }); }, actions: true }, "./pages/thanks.ts": { default: () => {} } }, "server");
    const open = () => {
      app?.dispose();
      router = new AppRouter({ routes, i18n, fetchPayload: fetched }, matchRoute(routes, "/", i18n), { status: 200 });
      router.entries.saveable.restore(kept);
      app = renderComposable(document.createElement("div"), () => RouterHost(router, (page) => page()));
    };
    open();
    for (const [name, value] of Object.entries({ name: "Ana", password: "p", pin: "1" })) own!.set(name as "name", value);
    kept = router.entries.saveable.performSave();
    expect(JSON.stringify(kept)).toContain("Ana");
    open();
    expect(own!.values).toEqual({ name: "Ana", password: "", pin: "" });
    answer({ redirect: "/thanks" });
    await own!.submit();
    expect(JSON.stringify(router.entries.saveable.performSave())).not.toContain("Ana");
  });

  it("router.refresh() gets the data again, and keeps what was typed", async () => {
    show({ status: 200, data: "old" });
    form.set("name", "typed");
    fetched.mockResolvedValueOnce({ status: 200, data: "new" });
    await router.refresh();
    await settle();
    expect([document.querySelector("h1")!.textContent, form.values.name]).toEqual(["data new", "typed"]);
  });

  it("says so when the form does not arrive, and keeps what was typed", async () => {
    show({ status: 200, data: "" }, "That did not work.");
    form.set("name", "x");
    sent.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    expect(await form.submit()).toBe(false);
    flushSync();
    expect([$("strong").textContent, form.values.name]).toEqual(["That did not work.", "x"]);
    answer({}, 500);
    expect(await form.submit()).toBe(false);
    sent.mockResolvedValueOnce(new Response("<!doctype html>", { status: 200, headers: { "Content-Type": "text/html" } }));
    expect(await form.submit()).toBe(false);
  });
});

it("formAction() keeps its types", () => {
  formAction(definition(), ({ name }) => { name.toUpperCase(); });
  // @ts-expect-error the form has no such field
  formAction(definition(), ({ other }) => { other; });
});
