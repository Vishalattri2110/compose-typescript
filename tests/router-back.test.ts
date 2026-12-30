import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Column, LocalRouter, createApp, mutableStateOf, rememberNavigationBlocker, type Content, type Router } from "../src/framework.ts";
import { addBackEntry } from "../src/basic/overlay/back-entry.ts";
import { activeCompositions } from "../src/runtime/composer.ts";
import { Text } from "../src/ui/index.ts";
import { collectListeners, fakeHistory, settle } from "./fake-history.ts";

let forgetListeners: () => void;
let browser: ReturnType<typeof fakeHistory>;
let router: Router;
const ask = mutableStateOf(false);
let blocker: ReturnType<typeof rememberNavigationBlocker>;

const page = (name: string) => ({ default: () => Text(name) });
const layout = (content: Content) => {
  router = LocalRouter.current;
  blocker = rememberNavigationBlocker(ask.value);
  Column({ as: "main" }, content);
};
const main = () => document.querySelector("main")?.textContent;
const start = (url: string) => {
  browser = fakeHistory(url);
  createApp({ pages: { "./pages/index.ts": page("home"), "./pages/tasks/index.ts": page("tasks"), "./pages/tasks/[id].ts": page("task") }, i18n: { locales: ["en", "id"] }, layout });
};
const go = async (url: string) => { router.navigate(url); await settle(); };

beforeEach(() => {
  forgetListeners = collectListeners();
  document.body.innerHTML = '<div id="app"></div>';
  ask.value = false;
  vi.stubGlobal("scrollTo", () => {});
});
afterEach(() => {
  for (const composition of activeCompositions()) composition.dispose();
  forgetListeners();
  browser.restore();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("router.back()", () => {
  it("goes to the page before this one, and not to the fallback", async () => {
    start("/tasks");
    await go("/tasks/7");
    router.back("/");
    await settle();
    expect([main(), location.pathname, browser.index]).toEqual(["tasks", "/tasks", 0]);
  });

  it("keeps people in the app who came through a link, and does not keep the page they leave", async () => {
    start("/tasks/7");
    router.back("/tasks");
    await settle();
    expect([main(), location.pathname, browser.length]).toEqual(["tasks", "/tasks", 1]);
  });

  it("goes to the first page of the same language when nobody says where to", async () => {
    start("/id/tasks/7");
    router.back();
    await settle();
    expect([main(), location.pathname]).toEqual(["home", "/id"]);
  });

  it("goes past an overlay that is open", async () => {
    start("/tasks");
    await go("/tasks/7");
    addBackEntry(() => {});
    expect(browser.index).toBe(2);
    router.back();
    await settle();
    expect([main(), browser.index]).toEqual(["tasks", 0]);
  });

  it("asks first when something is not saved", async () => {
    start("/tasks");
    await go("/tasks/7");
    ask.value = true;
    await settle();
    router.back();
    await settle();
    expect(main()).toBe("task");
    blocker.proceed();
    await settle();
    expect(main()).toBe("tasks");
  });
});
