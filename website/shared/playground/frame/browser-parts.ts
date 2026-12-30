import type { Note } from "./console.ts";

/**
 * Parts of a browser that do nothing in a frame without rights, or that would reach the page around it. Programs get something that
 * works as far as it can, or a line in the console that says why not.
 */

/**
 * Back and forward inside of the result. The real history belongs to the page around it, and Safari lets a frame move that page. It is
 * replaced where all of it comes from, so there is no way back to the original here.
 */
const installHistory = (): void => {
  const entries: unknown[] = [null];
  let at = 0;
  const go = (steps = 0) => void setTimeout(() => {
    const next = at + steps;
    if (!steps || next < 0 || next >= entries.length) return;
    at = next;
    dispatchEvent(new PopStateEvent("popstate", { state: entries[at] }));
  });
  const own: Partial<History> = {
    pushState: (state) => { entries.splice(++at, Infinity, structuredClone(state)); },
    replaceState: (state) => { entries[at] = structuredClone(state); },
    go, back: () => go(-1), forward: () => go(1),
  };
  for (const [name, value] of Object.entries(own)) Object.defineProperty(History.prototype, name, { value, writable: false, configurable: false });
  Object.defineProperty(History.prototype, "state", { get: () => entries[at] });
  Object.defineProperty(History.prototype, "length", { get: () => entries.length });
};

/** A frame that must not send forms does not tell the program about them either, at least in Chrome. */
const installForms = (note: Note): void => {
  addEventListener("click", (event) => {
    const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement | HTMLInputElement>("button,input") : null;
    const form = button?.form;
    if (event.defaultPrevented || !form || !/^(?:submit|image)$/.test(button.type)) return;
    event.preventDefault();
    if (!form.noValidate && !button.formNoValidate && !form.reportValidity()) return;
    const isSent = form.dispatchEvent(new SubmitEvent("submit", { bubbles: true, cancelable: true, submitter: button }));
    if (isSent) note("info", "The form would be sent now. The playground sends nothing.");
  });
};

const installLinks = (note: Note): void => {
  addEventListener("click", (event) => {
    const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
    if (!link || event.defaultPrevented) return;
    event.preventDefault();
    const href = link.getAttribute("href")!;
    const target = href.startsWith("#") && document.getElementById(href.slice(1));
    if (target) target.scrollIntoView();
    else note("info", `This link leads to ${href}. The result stays here.`);
  });
};

const installQuestions = (note: Note): void => {
  const tell = (name: string) => (text?: unknown) => note("info", `${name}: ${String(text ?? "")}`);
  const [showAlert, showConfirm, showPrompt] = ["alert", "confirm", "prompt"].map(tell);
  Object.assign(window, {
    alert: showAlert,
    confirm: (text: unknown) => { showConfirm(text); return false; },
    prompt: (text: unknown) => { showPrompt(text); return null; },
  });
};

export const installBrowserParts = (note: Note): void => {
  installHistory();
  installForms(note);
  installLinks(note);
  installQuestions(note);
  document.addEventListener("securitypolicyviolation", ({ blockedURI, effectiveDirective }) => {
    note("warn", `Blocked: ${blockedURI || effectiveDirective}. The result has no connection to the internet.`);
  });
};
