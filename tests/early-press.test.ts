import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { repeatEarlyPress } from "../src/app/early-press.ts";
import { Element as Tag, mutableStateOf, remember, renderComposable, renderToString } from "../src/framework.ts";
import { earlyEvents, EARLY_EVENTS_SCRIPT, forgetEarlyEvents } from "../src/host/early-events.ts";

const heard: string[] = [];
let box: HTMLElement;
const $ = <E extends HTMLElement = HTMLElement>(selector: string) => box.querySelector<E>(selector)!;
/** Nothing covers an element here, unless a test says so. */
let atPoint: Element | null | undefined;

const receive = (html: string) => {
  box.innerHTML = html;
  new Function(EARLY_EVENTS_SCRIPT)();
};
const click = (el: Element, init: MouseEventInit = {}) => {
  atPoint = atPoint === undefined ? el : atPoint;
  el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1, clientX: 5, clientY: 5, ...init }));
};
/** The page is there now, and listens. */
const takeOver = () => {
  for (const type of ["click", "keydown", "submit"]) {
    box.addEventListener(type, (e) => {
      if (type === "submit") e.preventDefault();
      heard.push(`${type} ${(e.target as Element).closest("[id]")!.id}`);
    });
  }
  repeatEarlyPress(box);
  forgetEarlyEvents();
};

beforeEach(() => {
  heard.length = 0;
  atPoint = undefined;
  box = document.body.appendChild(document.createElement("div"));
  document.elementFromPoint = () => atPoint ?? null;
  Element.prototype.getBoundingClientRect = () => ({ top: 10, bottom: 30, height: 20 }) as DOMRect;
});
const { getBoundingClientRect } = Element.prototype;
const { elementFromPoint } = document;
afterEach(() => {
  forgetEarlyEvents();
  document.body.innerHTML = "";
  Element.prototype.getBoundingClientRect = getBoundingClientRect;
  document.elementFromPoint = elementFromPoint;
  vi.restoreAllMocks();
});

describe("a press before the page is taken over", () => {
  it("is done once afterwards, however often it was tried", () => {
    receive('<button type="button" id="menu"><i>Menu</i></button>');
    for (let i = 0; i < 3; i++) click($("i"));
    takeOver();
    expect(heard).toEqual(["click menu"]);
    expect(document.activeElement).toBe($("#menu"));
    expect(earlyEvents()).toEqual([]);
  });

  it("comes after what was typed before it", () => {
    const Page = () => {
      const text = remember(() => mutableStateOf(""));
      Tag("input", { value: text.value, on: { input: (e) => { text.value = e.currentTarget.value; } } });
      Tag("button", { attrs: { type: "button", id: "add" }, on: { click: () => void heard.push(`add ${text.value}`) } });
    };
    receive(renderToString(() => Page()).html);
    $<HTMLInputElement>("input").value = "milk";
    $("input").dispatchEvent(new Event("input", { bubbles: true }));
    click($("#add"));
    const app = renderComposable(box, () => Page());
    repeatEarlyPress(box);
    expect(heard).toEqual(["add milk"]);
    app.dispose();
  });

  it("is written down no longer", () => {
    receive('<button type="button" id="menu"></button>');
    const events = earlyEvents();
    takeOver();
    click($("#menu"));
    expect(events.length).toBe(0);
  });

  it.each([
    ["a link", '<a href="/x"><b>x</b></a>', "b"], ["a summary", "<details><summary>x</summary></details>", "summary"], ["a checkbox", '<input type="checkbox">', "input"],
    ["a label", "<label><b>x</b><input></label>", "b"], ["a popover", '<button type="button" popovertarget="p"></button>', "button"],
    ["a form for the server", '<form method="post"><button>x</button></form>', "button"],
  ])("is left to the browser on %s", (_, html, selector) => {
    receive(html);
    $("form,a")?.addEventListener("click", (e) => e.preventDefault(), { once: true });
    // As the browser leaves it: these are not stopped by anybody.
    const events = earlyEvents() as Event[];
    atPoint = $(selector);
    const press = new MouseEvent("click", { bubbles: true, detail: 1 });
    Object.defineProperty(press, "target", { value: $(selector) });
    events.push(press);
    const again = vi.fn();
    box.addEventListener("click", again);
    repeatEarlyPress(box);
    expect(again).not.toHaveBeenCalled();
  });

  it("is forgotten when something covers the button, or it was scrolled away", () => {
    receive('<button type="button" id="menu"></button>');
    atPoint = box;
    click($("#menu"));
    takeOver();
    expect(heard).toEqual([]);
  });

  it.each(["disabled", 'aria-disabled="true"'])("is forgotten when the button is off by now: %s", (attribute) => {
    receive('<button type="button" id="menu"></button>');
    click($("#menu"));
    $("#menu").setAttribute(attribute.split("=")[0], "true");
    takeOver();
    expect(heard).toEqual([]);
  });

  it("is forgotten when the button is gone", () => {
    receive('<button type="button" id="menu"></button>');
    click($("#menu"));
    $("#menu").remove();
    takeOver();
    expect(heard).toEqual([]);
  });

  it("is forgotten after three seconds", () => {
    receive('<button type="button" id="menu"></button>');
    click($("#menu"));
    const now = performance.now();
    vi.spyOn(performance, "now").mockReturnValue(now + 3100);
    takeOver();
    expect(heard).toEqual([]);
  });

  it("is forgotten when the person has gone on to type", () => {
    receive('<button type="button" id="menu"></button><input>');
    click($("#menu"));
    $("input").dispatchEvent(new Event("input", { bubbles: true }));
    takeOver();
    expect(heard).toEqual([]);
  });

  it("can be the Enter key on something that is no button of the browser", () => {
    receive('<div role="button" tabindex="0" id="card"></div>');
    $("#card").focus();
    $("#card").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    takeOver();
    expect(heard).toEqual(["keydown card"]);
  });
  it("is no other key", () => {
    receive('<div role="button" tabindex="0" id="card"></div>');
    $("#card").focus();
    $("#card").dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
    takeOver();
    expect(heard).toEqual([]);
  });
});

describe("a form that is sent before the page is taken over", () => {
  const send = (form: HTMLElement) => {
    const event = new Event("submit", { bubbles: true, cancelable: true });
    form.dispatchEvent(event);
    return event.defaultPrevented;
  };

  it("does not put what was typed into the address, and is sent afterwards", () => {
    receive('<form id="sign-in" novalidate><input name="password"><button>x</button></form>');
    expect(send($("form"))).toBe(true);
    takeOver();
    expect(heard).toEqual(["submit sign-in"]);
  });

  it.each(['method="post" novalidate', 'action="/search"', 'action="/search" novalidate', ""])("is left to the browser when it can do that: <form %s>", (attributes) => {
    receive(`<form ${attributes}></form>`);
    expect(send($("form"))).toBe(false);
    expect(earlyEvents().length).toBe(0);
  });
});
