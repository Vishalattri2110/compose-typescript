/**
 * A small form for the routes of src/api. The page itself sends the request, like the app would: with the cookies of this browser, and under
 * the same rules. The dev server has nothing that sends requests for somebody, so there is nothing that another website could use.
 */
import { withBase } from "../../router/urls.ts";
import { button, el, refill } from "../panel/elements.ts";
import { valueLines, type ValueLine } from "../panel/value-view.ts";
import { coverBody, coverHeaders, coverText } from "./cover.ts";
import { sizeWords } from "./loaded-data.ts";
import { msWords, statusWord } from "./request-parts.ts";
import type { ApiRouteInfo, ServerRequests } from "./server-requests.ts";

const WITH_BODY = ["POST", "PUT", "PATCH"];
const namesIn = (pattern: string): string[] => [...pattern.matchAll(/\[([^\]]+)\]/g)].map(([, name]) => name);

interface Result {
  status: number | null;
  ms: number;
  type: string;
  text: string;
  error: string | null;
  headers: Record<string, string>;
}

export const createApiForm = (server: ServerRequests) => {
  let routes: ApiRouteInfo[] | null = null;
  let isLoading = false;
  let result: Result | null = null;
  const open = new Set<string>(["answer"]);

  const route = el("select", { "aria-label": "Route", on: { change: () => drawFields() } });
  const method = el("select", { "aria-label": "Method", on: { change: () => drawBody() } });
  const params = el("div", { class: "fields" });
  const query = el("input", { type: "text", "aria-label": "Query", placeholder: "page=2&sort=new", spellcheck: "false", autocomplete: "off" });
  const body = el("textarea", { rows: 4, "aria-label": "JSON to send", spellcheck: "false", placeholder: '{ "text": "Hello" }' });
  const bodyLabel = el("label", {}, "JSON to send", body);
  const problem = el("p", { class: "problem", role: "alert" });
  const send = el("button", { type: "submit" }, "Send");
  const form = el("form", { class: "form", "aria-label": "Try a route of src/api" },
    el("div", { class: "pair" }, el("label", {}, "Route", route), el("label", {}, "Method", method)), params, el("label", {}, "Query", query), bodyLabel, problem, el("div", { class: "buttons" }, send));
  const answer = el("div", { class: "answer", role: "region", "aria-label": "Answer" });
  const empty = el("p", { class: "empty" });
  const chosen = (): ApiRouteInfo | undefined => routes?.find(({ pattern }) => pattern === route.value);

  const drawBody = (): void => {
    bodyLabel.hidden = !WITH_BODY.includes(method.value);
    send.textContent = `Send ${method.value}`;
  };
  const drawFields = (): void => {
    const { pattern = "", methods = [] } = chosen() ?? {};
    const before = method.value;
    method.replaceChildren(...methods.map((name) => el("option", { value: name }, name)));
    method.value = methods.includes(before) ? before : (methods[0] ?? "");
    params.hidden = !namesIn(pattern).length;
    params.replaceChildren(...namesIn(pattern).map((name) => el("label", {}, `[${name}]`, el("input", { type: "text", "aria-label": `[${name}]`, "data-id": name, spellcheck: "false", autocomplete: "off" }))));
    drawBody();
  };
  const drawRoutes = (): void => {
    const before = route.value;
    form.hidden = !routes?.length;
    empty.hidden = Boolean(routes?.length);
    empty.textContent = isLoading ? "Looking for routes…" : routes ? "There is no route in src/api. A file such as src/api/notes.ts with export default apiRoute({ ... }) makes one, and src/server.ts names the folder." : "The dev server did not answer.";
    route.replaceChildren(...(routes ?? []).map(({ pattern }) => el("option", { value: pattern }, pattern)));
    route.value = routes?.some(({ pattern }) => pattern === before) ? before : (routes?.[0]?.pattern ?? "");
    drawFields();
  };
  const loadRoutes = async (): Promise<void> => {
    if (isLoading) return;
    isLoading = true;
    if (!routes) drawRoutes();
    const found = await server.apiRoutes();
    isLoading = false;
    // The same as before: what is typed stays.
    if (routes && JSON.stringify(found) === JSON.stringify(routes)) return;
    routes = found;
    drawRoutes();
  };

  const complain = (words: string, field: HTMLElement): void => {
    problem.textContent = words;
    field.setAttribute("aria-invalid", "true");
    field.focus();
  };
  const drawAnswer = (): void => {
    if (!result) return answer.replaceChildren();
    const { status, ms, type, text, error, headers } = result;
    const isJson = /\bjson\b/i.test(type);
    const value = isJson ? coverBody(text) : undefined;
    const lines: ValueLine[] = [...(value === undefined ? [] : [{ id: "answer", name: "answer", value }]), { id: "headers", name: "headers", value: headers }];
    refill(answer, el("h3", { role: "status" }, statusWord(status, error), el("span", { class: "muted" }, ` in ${msWords(ms)} ms${text ? `, ${sizeWords(new TextEncoder().encode(text).length)}` : ""}`)),
      error && el("p", { class: "problem" }, error), valueLines(lines, { open, onToggle: drawAnswer }),
      value === undefined && text && el("pre", {}, coverText(text)));
  };
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    problem.textContent = "";
    const fields = [...params.querySelectorAll("input")];
    for (const field of [...fields, body]) field.removeAttribute("aria-invalid");
    const missing = fields.find((field) => !field.value.trim());
    if (missing) return complain(`[${missing.dataset.id}] needs a value.`, missing);
    const hasBody = !bodyLabel.hidden;
    try {
      if (hasBody) JSON.parse(body.value);
    } catch (error) {
      return complain(`This is not JSON. ${(error as Error).message}`, body);
    }
    const path = route.value.replace(/\[([^\]]+)\]/g, (_, name: string) => {
      const { value } = fields.find((field) => field.dataset.id === name)!;
      // In "[...path]", a slash is one of the address.
      return (name.startsWith("...") ? value.split("/").filter(Boolean) : [value]).map(encodeURIComponent).join("/");
    });
    void ask(`${withBase(path)}${query.value.trim() ? `?${query.value.trim().replace(/^\?/, "")}` : ""}`, { method: method.value, headers: { Accept: "application/json", ...(hasBody && { "Content-Type": "application/json" }) }, ...(hasBody && { body: body.value }) });
  });
  const ask = async (url: string, init: RequestInit): Promise<void> => {
    send.disabled = true;
    const from = performance.now();
    try {
      const response = await fetch(url, init);
      const text = await response.text();
      result = { status: response.status, ms: performance.now() - from, type: response.headers.get("Content-Type") ?? "", text, error: null, headers: coverHeaders(response.headers.entries()) };
    } catch (error) {
      result = { status: null, ms: performance.now() - from, type: "", text: "", error: String((error as Error).message), headers: {} };
    }
    send.disabled = false;
    drawAnswer();
  };

  const note = el("p", { class: "muted" }, "This sends a real request, with the cookies of this browser. What is pretended does not count here.");
  form.append(note);
  let isShown = false;
  return {
    element: el("div", { class: "view" }, el("div", { class: "bar" }, el("span", { class: "muted" }, "Routes of src/api"), el("span", { class: "space" }), button("Look for routes again", () => void loadRoutes())), el("div", { class: "scroll" }, empty, form, answer)),
    update() {
      if (isShown) return;
      isShown = true;
      void loadRoutes();
    },
  };
};
