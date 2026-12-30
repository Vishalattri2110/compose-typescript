import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handOver, takeOver, whatWouldBeLost } from "../src/dev/stage/hand-over.ts";

const add = (type: string, properties: { name?: string; value?: string; checked?: boolean; autocomplete?: string } = {}): HTMLInputElement =>
  Object.assign(document.body.appendChild(document.createElement("input")) as HTMLElement, { type, ...properties }) as HTMLInputElement;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const nobody = () => {};

beforeEach(() => sessionStorage.clear());
afterEach(() => document.body.replaceChildren());

describe("fields of a page that loads again", () => {
  it("get back what was in them, and the app hears of it", () => {
    for (const value of ["Ada", "second"]) add("text", { name: "name", value });
    add("checkbox", { name: "agreed", checked: true });
    handOver(document, { takesFocus: true });
    document.body.replaceChildren();
    const [first, second, agreed] = [add("text", { name: "name" }), add("text", { name: "name" }), add("checkbox", { name: "agreed" })];
    const heard: string[] = [];
    for (const type of ["input", "change", "click"]) document.body.addEventListener(type, ({ target }) => heard.push(`${type} ${(target as HTMLInputElement).name}`));
    expect(takeOver(document, () => true, nobody)).toEqual({ takesFocus: true });
    expect([first.value, second.value, agreed.checked]).toEqual(["Ada", "second", true]);
    expect(heard).toEqual(expect.arrayContaining(["input name", "change name", "click agreed"]));
    // Only once: the next reload is one of the person.
    expect(takeOver(document, () => true, nobody)).toBeNull();
  });

  it("wait until the app is there, and for fields that come later", async () => {
    add("text", { name: "late", value: "typed" });
    handOver(document, { takesFocus: false });
    document.body.replaceChildren();
    let isReady = false;
    const late = add("text", { name: "late" });
    takeOver(document, () => isReady, nobody);
    expect(late.value).toBe("");
    isReady = true;
    await wait(200);
    expect(late.value).toBe("typed");
  });

  it("never have a secret written down", () => {
    add("password", { value: "hunter2" });
    add("text", { value: "4111", autocomplete: "cc-number" });
    handOver(document, { takesFocus: false });
    expect(JSON.stringify({ ...sessionStorage }) + sessionStorage.getItem("compose-typescript:hand-over")).not.toMatch(/hunter2|4111/);
  });

  it("are not those of another page", () => {
    add("text", { name: "a", value: "x" });
    handOver(document, { takesFocus: false });
    const kept = JSON.parse(sessionStorage.getItem("compose-typescript:hand-over")!) as { href: string };
    sessionStorage.setItem("compose-typescript:hand-over", JSON.stringify({ ...kept, href: `${kept.href}other` }));
    expect(takeOver(document, () => true, nobody)).toBeNull();
  });

  it("tell which one had the focus", () => {
    add("text", { name: "a", value: "x" }).focus();
    handOver(document, { takesFocus: false });
    document.body.replaceChildren();
    const field = add("text", { name: "a" });
    const onFocused = vi.fn();
    takeOver(document, () => true, onFocused);
    expect([onFocused.mock.calls, document.activeElement]).toEqual([[[field]], field]);
  });
});

describe("what a reload would take away", () => {
  it("is a dialog, and a password that was typed", () => {
    expect(whatWouldBeLost(document)).toBeNull();
    const password = add("password");
    expect(whatWouldBeLost(document)).toBeNull();
    password.value = "x";
    expect(whatWouldBeLost(document)).toContain("password");
    document.body.appendChild(document.createElement("dialog")).setAttribute("open", "");
    expect(whatWouldBeLost(document)).toContain("dialog");
  });
});
