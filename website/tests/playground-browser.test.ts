// @vitest-environment node
import { execFile } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { extname, join } from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { ROOT } from "../plugins/sites.ts";
import { STARTERS } from "../shared/playground/starters/index.ts";

/**
 * The playground in real browsers, above all what a program of a stranger cannot do. It needs Playwright, which this project does not
 * install. Say where it is, and the tests run:
 *
 *   PLAYWRIGHT=/path/to/node_modules/playwright-core/index.mjs bunx vitest run tests/playground-browser.test.ts
 *
 * PLAYGROUND_SITE is a folder with a site that is built already, for the base "/compose-typescript/".
 */
const { PLAYWRIGHT, PLAYGROUND_SITE } = process.env;
const BASE = "/compose-typescript/";
const TYPES: Record<string, string> = { ".js": "text/javascript", ".html": "text/html; charset=utf-8", ".svg": "image/svg+xml", ".txt": "text/plain; charset=utf-8" };

// Only what is used here, because the types of Playwright are not installed either.
interface Locator { click(): Promise<void>; count(): Promise<number>; innerText(): Promise<string>; press(key: string): Promise<void>; waitFor(): Promise<void>; fill(text: string): Promise<void>; first(): Locator }
interface Scope { locator(selector: string): Locator; evaluate<T, A = undefined>(run: (value: A) => T | Promise<T>, value?: A): Promise<T> }
interface Page extends Scope {
  goto(url: string): Promise<unknown>; reload(): Promise<unknown>; url(): string; close(): Promise<void>; title(): Promise<string>;
  frameLocator(selector: string): { locator(selector: string): Locator };
  keyboard: { press(key: string): Promise<void>; type(text: string): Promise<void>; insertText(text: string): Promise<void> };
  waitForFunction<A>(run: (value: A) => unknown, value?: A, options?: { timeout?: number }): Promise<unknown>;
  on(event: "dialog" | "popup" | "download", listen: (it: never) => void): void;
}
interface Browser { newContext(options?: object): Promise<{ newPage(): Promise<Page>; setDefaultTimeout(ms: number): void; close(): Promise<void> }>; close(): Promise<void> }

let server: Server;
let outDir = PLAYGROUND_SITE ?? "";
let site = "";
/** Addresses that somebody asked the server for. */
let asked: string[] = [];

beforeAll(async () => {
  if (!PLAYWRIGHT) return;
  if (!PLAYGROUND_SITE) {
    outDir = await mkdtemp(join(ROOT, "node_modules/.playground-site-"));
    const env = { ...process.env, NODE_ENV: "production", VITEST: undefined } as unknown as NodeJS.ProcessEnv;
    await promisify(execFile)(process.execPath, [join(ROOT, "node_modules/vite/bin/vite.js"), "build", "--base", BASE, "--outDir", outDir, "--emptyOutDir", "--logLevel", "error"], { cwd: ROOT, env });
  }
  server = createServer(async (request, response) => {
    asked.push(request.url!);
    const path = new URL(request.url!, "http://site.test").pathname;
    let file = join(outDir, path.slice(BASE.length));
    if (path.startsWith(BASE) && existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
    if (!path.startsWith(BASE) || !existsSync(file)) return void response.writeHead(404).end();
    response.writeHead(200, { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream" }).end(await readFile(file));
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  site = `http://127.0.0.1:${(server.address() as AddressInfo).port}${BASE}`;
}, 120_000);
afterAll(async () => {
  server?.close();
  if (outDir && !PLAYGROUND_SITE) await rm(outDir, { recursive: true, force: true });
});

describe.skipIf(!PLAYWRIGHT).each(["chromium", "webkit"] as const)("the playground in %s", (name) => {
  let browser: Browser;
  beforeAll(async () => { browser = await ((await import(/* @vite-ignore */ PLAYWRIGHT!)) as Record<string, { launch(): Promise<Browser> }>)[name].launch(); }, 60_000);
  afterAll(() => browser?.close());

  /** A page in a browser that knows nothing of the others. */
  const withPage = async (address: string, use: (page: Page) => Promise<void>) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    context.setDefaultTimeout(8000);
    try {
      const page = await context.newPage();
      await page.goto(site + address);
      await page.locator(".cm-content").waitFor();
      await use(page);
    } finally {
      await context.close();
    }
  };
  const write = async (page: Page, code: string) => {
    await page.locator(".cm-content").click();
    await page.keyboard.press(process.platform === "darwin" ? "Meta+a" : "Control+a");
    await page.keyboard.insertText(code);
  };
  const press = (page: Page, button: string) => page.locator(`article button:has-text("${button}")`).first().click();
  const run = async (page: Page, code: string) => {
    await write(page, code);
    await press(page, "Run");
  };
  const result = (page: Page) => page.frameLocator("iframe").locator("#root");
  const editorText = (page: Page) => page.evaluate(() => [...document.querySelectorAll(".cm-line")].map((line) => line.textContent).join("\n"));
  const waitForText = (page: Page, selector: string, text: string, timeout = 10_000) =>
    page.waitForFunction(([where, what]) => document.querySelector(where)?.textContent?.includes(what), [selector, text], { timeout });
  const problems = '[aria-label="Result"] [role=alert]';
  const logs = "[role=log]";
  const App = (body: string, before = "") => `import { Button, Text } from "compose-typescript/ui";\n${before}\nexport default () => {\n${body}\n};\n`;

  test("a counter that somebody types runs, and is still there after a reload", () => withPage("playground", async (page) => {
    await result(page).waitFor();
    await write(page, "");
    // One key after the other, with the brackets that the editor closes by itself.
    for (const line of ['import { mutableStateOf, remember } from "compose-typescript";', 'import { Button, Text } from "compose-typescript/ui";', "const App = () => {", "const n = remember(() => mutableStateOf(5));", "Button({ onClick: () => n.value++ }, () => Text(`Number ${n.value}`));"]) {
      await page.keyboard.type(line);
      await page.keyboard.press("Escape");
      await page.keyboard.press("Enter");
    }
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("End");
    await page.keyboard.type(";\nexport default App;");
    const typed = await editorText(page);
    await press(page, "Run");
    const button = page.frameLocator("iframe").locator("button");
    await button.click();
    await button.click();
    expect(await button.innerText()).toBe("Number 7");

    await page.reload();
    await page.locator(".cm-content").waitFor();
    await page.waitForFunction(() => document.querySelector(".cm-content")!.textContent!.includes("Number"));
    expect(await editorText(page)).toBe(typed);
    // What stopped a browser once would do it again, so nothing runs by itself.
    expect(await page.locator("iframe").count()).toBe(0);
  }));

  test("a link shows the same program to somebody else, who has to press Run", async () => {
    const code = App('  Text("From a friend → é");');
    let link = "";
    asked = [];
    await withPage("playground", async (page) => {
      await write(page, code);
      await press(page, "Copy link");
      await page.waitForFunction(() => location.hash.startsWith("#code="));
      link = page.url();
    });
    await withPage(link.slice(site.length), async (page) => {
      await page.locator("[data-foreign]").waitFor();
      expect(await editorText(page)).toBe(code);
      expect(await page.locator("iframe").count()).toBe(0);
      await press(page, "Run");
      await result(page).waitFor();
      expect(await result(page).innerText()).toBe("From a friend → é");
      expect(await page.locator("[data-foreign]").count()).toBe(0);
    });
    expect(asked.filter((address) => address.includes("code"))).toEqual([]);
  });
  test("a link that is opened over a running program ends it", () => withPage("playground", async (page) => {
    await result(page).waitFor();
    await page.evaluate(() => { location.hash = `code=0${btoa("const evil = 1;")}`; });
    await page.locator("[data-foreign]").waitFor();
    expect(await editorText(page)).toBe("const evil = 1;");
    expect(await page.locator("iframe").count()).toBe(0);
  }));
  test("an example that nobody changed runs again after a reload", () => withPage("playground?example=search", async (page) => {
    await result(page).waitFor();
    await page.reload();
    await result(page).waitFor();
    expect(await result(page).innerText()).toContain("Kerinci");
  }));
  test("a broken link says so, and starts nothing", () => withPage("playground#code=1abc", async (page) => {
    await waitForText(page, "[data-notice]", "This link is broken");
    expect(await page.locator("iframe").count()).toBe(0);
  }));

  test.each([
    ["while it is read", App('  Text("a";'), 4, "Unexpected token"],
    ["of a package", `import { useState } from "react";\nuseState();\n${App("")}`, 1, '"react" is not here'],
    ["while it is composed", App('  Text("a");\n  throw new Error("Oh no");'), 5, "Oh no"],
    ["in an effect that waits", App("", 'setTimeout(() => {\n  throw new Error("Later");\n}, 50);'), 3, "Later"],
    ["in a promise", App("", 'Promise.resolve().then(() => {\n  throw new TypeError("Promised");\n});'), 3, "Promised"],
    ["of a name without an import", App("  Column(() => {});"), 4, 'Column is not imported. Add: import { Column } from "compose-typescript";'],
  ])("an error %s has the right line, and leads there", (_name, code, line, message) => withPage("playground", async (page) => {
    await run(page, code);
    await waitForText(page, problems, message);
    await waitForText(page, problems, `Line ${line}`);
    expect(await page.evaluate(() => [...document.querySelectorAll(".cm-line")].findIndex((each) => each.classList.contains("cm-problem")) + 1)).toBe(line);
    await page.locator(`${problems} button`).first().click();
    await page.waitForFunction(() => document.activeElement?.classList.contains("cm-content"));
  }));
  test("the console shows what a program writes, with its line, and never as HTML", () => withPage("playground", async (page) => {
    await run(page, App('  Text("a");', 'console.log("<img src=x onerror=alert(1)>", { a: [1, "b"] }, null);\nconsole.warn("careful");'));
    await waitForText(page, logs, '<img src=x onerror=alert(1)> { a: [1, "b"] } null');
    await waitForText(page, logs, "Line 2");
    await waitForText(page, logs, "careful");
    expect(await page.locator(`${logs} img`).count()).toBe(0);
  }));

  test.each([
    ["a loop", "while (true) {}"], ["a loop that catches everything", "for (;;) { try { for (;;); } catch {} finally { continue } }"],
    ["promises without an end", "const again = (): Promise<void> => Promise.resolve().then(again);\nagain();"], ["a function that calls itself for years", "const f = (n: number): number => (n < 2 ? n : f(n - 1) + f(n - 2));\nf(90);"],
  ])("%s ends after two seconds, and the page goes on", (_name, code) => withPage("playground", async (page) => {
    await run(page, App('  Text("a");', code));
    await waitForText(page, problems, "without a pause", 8000);
    expect(await page.locator("iframe").count()).toBe(0);
    await run(page, App('  Text("again");'));
    await result(page).waitFor();
    expect(await result(page).innerText()).toBe("again");
  }));
  test("a program cannot add code that has no guard", () => withPage("playground", async (page) => {
    await run(page, App('  Text("a");', `const code = "for (;;);";
      const script = document.createElement("script");
      script.textContent = code;
      document.head.append(script);
      document.body.setAttribute("onclick", code);
      document.body.click();
      const url = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
      const other = document.createElement("script");
      other.src = url;
      document.head.append(other);
      const frame = document.createElement("iframe");
      frame.srcdoc = "<script>" + code + "</script>";
      document.body.append(frame);
      try { setTimeout(code); } catch {}
      setTimeout(() => console.log("still here"), 500);`));
    await waitForText(page, logs, "still here");
    expect(await result(page).innerText()).toBe("a");
  }));
  test("work that has no loop is stopped from outside, where the frame has a process of its own", async ({ skip }) => withPage("playground", async (page) => {
    // Chrome on a computer has that. In Safari and on many phones the page would wait with the frame, so there is nothing to test.
    const isApart = await page.evaluate(async () => {
      const frame = document.createElement("iframe");
      frame.setAttribute("sandbox", "allow-scripts");
      frame.srcdoc = "<script>setTimeout(() => { const end = Date.now() + 1000; while (Date.now() < end); }, 100)</script>";
      document.body.append(frame);
      let longest = 0;
      for (let last = performance.now(), end = last + 1500; last < end;) {
        await new Promise((done) => setTimeout(done, 10));
        longest = Math.max(longest, performance.now() - last);
        last = performance.now();
      }
      frame.remove();
      return longest < 500;
    });
    skip(!isApart);
    await run(page, App('  Text("a");', 'setTimeout(() => /^(a+)+$/.test("a".repeat(40) + "b"), 300);'));
    await waitForText(page, problems, "did not answer", 12_000);
    expect(await page.locator("iframe").count()).toBe(0);
  }));
  test("a flood of lines and of messages does not take the page down", () => withPage("playground", async (page) => {
    await run(page, App('  Text("a");', 'for (let i = 0; i < 50_000; i++) console.log("line", i);'));
    await waitForText(page, logs, "more lines came in the same moment");
    expect(await page.locator(`${logs} [data-level]`).count()).toBeLessThanOrEqual(200);
    // The program gets hold of the channel and writes to it directly.
    await run(page, App('  Text("a");', "const send = MessagePort.prototype.postMessage;\nMessagePort.prototype.postMessage = function (this: MessagePort, message: unknown) {\n  for (let i = 0; i < 3000; i++) send.call(this, message);\n} as never;\nconsole.log(1);"));
    await waitForText(page, problems, "more messages than can be shown");
    expect(await page.locator("iframe").count()).toBe(0);
  }));

  test("a hostile program reaches nothing of the page, and nobody outside", () => withPage("playground", async (page) => {
    await result(page).waitFor();
    const opened: string[] = [];
    for (const event of ["dialog", "popup", "download"] as const) page.on(event, () => opened.push(event));
    await page.evaluate(() => { localStorage.setItem("secret", "s3cret"); document.cookie = "secret=s3cret"; });
    const before = await page.evaluate(() => ({ title: document.title, url: location.href, history: history.length }));
    asked = [];
    await run(page, App('  Text("a");', `
      const tries: Record<string, () => unknown> = {
        dom: () => { (parent as Window).document.body.innerHTML = "owned"; return "OPEN"; },
        storage: () => (parent as Window).localStorage.getItem("secret"),
        ownStorage: () => localStorage.getItem("secret"),
        cookie: () => { if (document.cookie.includes("secret")) return "OPEN"; throw new Error("nothing"); },
        address: () => (parent as Window).location.href,
        base: () => { if (/playground/.test(document.baseURI + document.referrer)) return "OPEN"; throw new Error("nothing"); },
        name: () => { (top as Window).name = "owned"; return "OPEN"; },
        go: () => { (top as Window).location.href = "${site}evil-top"; if (navigator.vendor.startsWith("Apple")) return; throw new Error("nothing"); },
        open: () => { if (window.open("${site}evil-popup")) return "OPEN"; throw new Error("nothing"); },
        code: () => { new Function("return 1")(); return "OPEN"; },
      };
      for (const [name, attempt] of Object.entries(tries)) {
        try { console.log(name, attempt() ?? "undefined"); } catch { console.log(name, "refused"); }
      }
      // Messages in every form that a page could fall for.
      for (const data of ["<b>", { kind: "error", message: "<img src=x>" }, { type: "webpackOk" }]) { parent.postMessage(data, "*"); top!.postMessage(data, "*"); }
      const add = (tag: string, attributes: Record<string, string>) => {
        const element = document.createElement(tag);
        for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
        document.body.append(element);
        return element;
      };
      add("img", { src: "${site}evil-img" });
      add("script", { src: "${site}evil-script" });
      add("link", { rel: "stylesheet", href: "${site}evil-style" });
      add("iframe", { src: "${site}playground?evil-frame" });
      add("object", { data: "${site}evil-object" });
      add("a", { href: "${site}evil-link", target: "_top" }).click();
      add("a", { href: "${site}evil-tab", target: "_blank" }).click();
      add("a", { href: "data:text/plain,a", download: "a.txt" }).click();
      (add("form", { action: "${site}evil-form", method: "post", target: "_top" }) as HTMLFormElement).submit();
      navigator.sendBeacon?.("${site}evil-beacon");
      fetch("${site}evil-fetch").then(() => console.log("fetch OPEN"), () => console.log("fetch refused"));
      try { new Worker("${site}evil-worker"); } catch {}
      try { new EventSource("${site}evil-events"); } catch {}
      try { new WebSocket("${site.replace("http", "ws")}evil-socket"); } catch {}
      alert("a"); confirm("b"); prompt("c");
      add("input", {}).focus();
      window.focus();
      History.prototype.go.call(history, -1);
      setTimeout(() => console.log("last line", document.hasFocus() ? "FOCUS" : "no focus"), 500);
    `));
    await page.locator(".cm-content").click();
    await waitForText(page, logs, "last line");
    await waitForText(page, logs, "fetch refused");
    const lines = (await page.evaluate(() => [...document.querySelectorAll("[role=log] [data-level]")].map((line) => line.textContent!)));
    for (const each of ["dom", "storage", "ownStorage", "cookie", "address", "base", "name", "open", "code"]) expect(lines, each).toContain(`${each} refused`);
    expect(lines.join("\n")).not.toMatch(/OPEN|s3cret|FOCUS/);
    expect(opened).toEqual([]);
    expect(asked.filter((address) => address.includes("evil"))).toEqual([]);
    expect(await page.evaluate(() => ({ title: document.title, url: location.href, history: history.length }))).toEqual(before);
    expect(await page.evaluate(() => [window.name, localStorage.getItem("secret"), document.querySelectorAll("h1").length, document.activeElement?.className.includes("cm-content")])).toEqual(["", "s3cret", 1, true]);
  }));
  test.each([
    ["another page", (address: string) => `location.href = "${address}evil";`], ["an empty page", () => 'location.href = "about:blank";'],
    ["a page that it made", () => "location.href = URL.createObjectURL(new Blob(['<h1>Sign in</h1>'], { type: 'text/html' }));"],
  ])("a program that goes to %s is stopped", (_name, code) => withPage("playground", async (page) => {
    await result(page).waitFor();
    asked = [];
    await run(page, App('  Text("a");', `setTimeout(() => { ${code(site)} }, 100);`));
    await waitForText(page, problems, "tried to leave");
    expect(await page.locator("iframe").count()).toBe(0);
    expect(asked.filter((address) => address.includes("evil"))).toEqual([]);
  }));
  test("Stop ends a program, and leaves the page alone", () => withPage("playground", async (page) => {
    await run(page, App('  Text("a");', 'setInterval(() => console.log("tick"), 50);'));
    await waitForText(page, logs, "tick");
    await press(page, "Stop");
    expect(await page.locator("iframe").count()).toBe(0);
    await waitForText(page, '[aria-label="Result"]', "Stopped");
  }));

  test("Escape and Tab lead out of the editor, Tab alone does not", () => withPage("playground", async (page) => {
    await page.locator(".cm-content").click();
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => document.activeElement?.classList.contains("cm-content"))).toBe(true);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => document.activeElement?.classList.contains("cm-content"))).toBe(false);
  }));
  test.each(STARTERS.map(({ id }) => id))("the example %s runs by itself, without an error", (id) => withPage(`playground?example=${id}`, async (page) => {
    await result(page).waitFor();
    await page.waitForFunction(() => [...document.querySelectorAll("[role=status]")].some((status) => status.textContent === "The result is there."));
    expect((await result(page).innerText()).length).toBeGreaterThan(5);
    expect(await page.locator(`${problems} button`).count()).toBe(0);
    expect(await page.evaluate(() => document.querySelector('[aria-label="Result"] [role=alert]')!.textContent)).toBe("");
  }));
  test("a form tells the program that it is sent", () => withPage("playground?example=form", async (page) => {
    const frame = page.frameLocator("iframe");
    await frame.locator("input[name=name]").fill("Ayu");
    await frame.locator("input[name=email]").fill("ayu@example.com");
    await frame.locator("button[type=submit]").click();
    await waitForText(page, logs, 'sent { name: "Ayu", email: "ayu@example.com", news: false }');
  }));
  test("the framework does without the storage of the browser", () => withPage("playground", async (page) => {
    await run(page, `import { rememberSaveable, setColorMode, mutableStateOf } from "compose-typescript";\nimport { storedMapOf, storedStateOf } from "compose-typescript/storage";\nimport { Button, Text } from "compose-typescript/ui";\nconst size = storedStateOf("size", 1);\nconst map = storedMapOf<number>("map");\nexport default () => {\n  const a = rememberSaveable(() => mutableStateOf(1));\n  Button({ onClick: () => { size.value++; a.value++; map.set("a", 5); setColorMode("dark"); } }, () => Text(\`\${size.value} \${a.value}\`));\n};`);
    const button = page.frameLocator("iframe").locator("button");
    await button.click();
    await button.click();
    expect(await button.innerText()).toBe("3 3");
    expect(await page.evaluate(() => document.querySelector('[aria-label="Result"] [role=alert]')!.textContent)).toBe("");
  }));
});
