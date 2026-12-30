import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BasicCheckbox, BasicRadio, BasicRadioGroup, BasicSelect, BasicTextArea, BasicTextField, Element, Form, Modifier, PatternVisualTransformation, digitsOnly, key,
  mutableStateOf, remember, rememberFormState, renderComposable, renderToString, type Composition, type Content,
} from "../src/framework.ts";
import { EARLY_EVENTS_SCRIPT, forgetEarlyEvents } from "../src/host/early-events.ts";
import { TextField as MaterialField } from "../src/material/index.ts";
import { TextField } from "../src/ui/index.ts";

const heard = vi.fn<(what: string) => void>();
let app: Composition | undefined;
let box: HTMLElement;
const $ = <E extends Element = HTMLInputElement>(selector: string) => box.querySelector<E>(selector)!;

/** What the server made, as somebody finds it before the code of the page is there. */
const receive = (content: Content) => {
  box = document.body.appendChild(document.createElement("div"));
  box.innerHTML = renderToString(content).html;
};
const takeOver = (content: Content) => { app = renderComposable(box, content); };
const visitBy = (type: string) => vi.spyOn(performance, "getEntriesByType").mockReturnValue([{ type } as unknown as PerformanceEntry]);

afterEach(() => {
  app?.dispose();
  app = undefined;
  document.body.innerHTML = "";
  forgetEarlyEvents();
  heard.mockReset();
  vi.restoreAllMocks();
});

describe("what was typed before the page is taken over", () => {
  it("stays, and reaches the state of every text field", () => {
    const seen: string[] = [];
    const Page = () => {
      const texts = remember(() => ["", "", "", "abc"].map((text) => mutableStateOf(text)));
      const props = (i: number) => ({ label: `field ${i}`, value: texts[i].value, onValueChange: (text: string) => { texts[i].value = text; } });
      BasicTextField(props(0));
      TextField(props(1));
      MaterialField(props(2));
      BasicTextArea(props(3));
      seen.splice(0, 4, ...texts.map((text) => text.value));
    };
    receive(() => Page());
    const fields = [...box.querySelectorAll<HTMLInputElement>("input,textarea")];
    fields.forEach((field, i) => { field.value = `typed ${i}`; });
    takeOver(() => Page());
    expect([...box.querySelectorAll("input,textarea")]).toEqual(fields);
    expect(fields.map((field) => field.value)).toEqual(["typed 0", "typed 1", "typed 2", "typed 3"]);
    expect(seen).toEqual(["typed 0", "typed 1", "typed 2", "typed 3"]);
  });

  it("can be refused or changed by the component, as if it had been typed now", () => {
    const Page = () => {
      const [digits, card, short] = remember(() => ["", "", ""].map((text) => mutableStateOf(text)));
      BasicTextField({ label: "digits", value: digits.value, onValueChange: (text) => { digits.value = text; }, inputTransformation: digitsOnly });
      BasicTextField({ label: "card", value: card.value, onValueChange: (text) => { heard(text); card.value = text; }, visualTransformation: PatternVisualTransformation("#### ####") });
      BasicTextField({ label: "short", value: short.value, onValueChange: (text) => { short.value = text.slice(0, 3); } });
    };
    receive(() => Page());
    const fields = [...box.querySelectorAll("input")];
    ["a1b2", "1234567", "abcdef"].forEach((text, i) => { fields[i].value = text; });
    takeOver(() => Page());
    expect(fields.map((field) => field.value)).toEqual(["12", "1234 567", "abc"]);
    expect(heard).toHaveBeenLastCalledWith("1234567");
  });

  it("is never overwritten in between, so the caret and an unfinished word stay", () => {
    const Page = () => {
      const text = remember(() => mutableStateOf(""));
      BasicTextField({ label: "word", value: text.value, onValueChange: (next) => { text.value = next; } });
    };
    receive(() => Page());
    const field = $("input");
    field.focus();
    field.value = "ni";
    const written = vi.fn();
    const { get, set } = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!;
    Object.defineProperty(field, "value", { configurable: true, get, set(value) { written(value); set!.call(this, value); } });
    takeOver(() => Page());
    expect(field.value).toBe("ni");
    expect(written).not.toHaveBeenCalled();
  });

  it("does not disturb a word that an input method is still working on", () => {
    const Page = () => {
      const text = remember(() => mutableStateOf(""));
      BasicTextField({ label: "digits", value: text.value, onValueChange: (next) => { heard(next); text.value = next; }, inputTransformation: digitsOnly });
    };
    receive(() => Page());
    new Function(EARLY_EVENTS_SCRIPT)();
    const field = $("input");
    field.focus();
    field.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
    field.value = "1x";
    takeOver(() => Page());
    expect([field.value, heard.mock.calls]).toEqual(["1x", []]);
    field.value = "1x2";
    field.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true }));
    expect([field.value, heard.mock.calls]).toEqual(["12", [["12"]]]);
  });

  it("goes into the state of a form", () => {
    let values: object = {};
    const Page = () => {
      const form = rememberFormState({ initial: { email: "", agreed: false } });
      values = form.values;
      Form({ state: form }, () => {
        BasicTextField({ label: "Email", ...form.field("email") });
        BasicCheckbox({ contentDescription: "Agreed", ...form.field("agreed") });
      });
    };
    receive(() => Page());
    $("[name=email]").value = "a@b.test";
    $("[name=agreed]").checked = true;
    takeOver(() => Page());
    expect(values).toEqual({ email: "a@b.test", agreed: true });
  });

  it("moves to the field that is there instead when the HTML did not fit", () => {
    const Page = ({ isServer }: { isServer: boolean }) => {
      const text = remember(() => mutableStateOf(""));
      Element(isServer ? "p" : "div", { text: "title" });
      BasicTextField({ label: "Name", name: "name", value: text.value, onValueChange: (next) => { text.value = next; } });
      Element("output", { text: text.value });
    };
    receive(() => Page({ isServer: true }));
    $("input").value = "Budi";
    takeOver(() => Page({ isServer: false }));
    expect([$("input").value, $("output").textContent]).toEqual(["Budi", "Budi"]);
  });

  it("stays in an element that people write in", () => {
    const Page = () => {
      const text = remember(() => mutableStateOf("before"));
      Element("div", { text: text.value, attrs: { contenteditable: "true" }, on: { input: (e) => { heard(e.currentTarget.textContent!); text.value = e.currentTarget.textContent!; } } });
    };
    receive(() => Page());
    new Function(EARLY_EVENTS_SCRIPT)();
    $("div").textContent = "before and after";
    $("div").dispatchEvent(new Event("input", { bubbles: true }));
    takeOver(() => Page());
    expect($("div").textContent).toBe("before and after");
    expect(heard.mock.calls).toEqual([["before and after"]]);
  });
});

describe("what was chosen before the page is taken over", () => {
  const Choices = () => {
    const [agreed, never, radio, select] = remember(() => [mutableStateOf(false), mutableStateOf(false), mutableStateOf("a"), mutableStateOf("b")] as const);
    BasicCheckbox({ checked: agreed.value, onCheckedChange: (next) => { heard("agreed"); agreed.value = next; }, modifier: Modifier.id("agreed") });
    BasicCheckbox({ checked: never.value, onCheckedChange: () => { heard("never"); }, modifier: Modifier.id("never") });
    BasicRadioGroup({ label: "Radio", value: radio.value, onValueChange: (next) => { heard(`radio ${next}`); radio.value = next; } }, () => {
      for (const value of ["a", "b", "c"]) key(value, () => BasicRadio({ value, modifier: Modifier.id(value) }));
    });
    BasicSelect({ value: select.value, onValueChange: (next) => { heard(`select ${next}`); select.value = next; }, options: ["a", "b", "c"].map((value) => ({ value, label: value })) });
    Element("output", { text: [agreed.value, never.value, radio.value, select.value].join(" ") });
  };

  it("stays, and a component can refuse it", () => {
    receive(() => Choices());
    $("#agreed").checked = $("#never").checked = $("#c").checked = true;
    $("select").value = "c";
    takeOver(() => Choices());
    expect($("output").textContent).toBe("true false c c");
    expect([$("#agreed").checked, $("#never").checked, $("#a").checked, $("#c").checked, $("select").value]).toEqual([true, false, false, true, "c"]);
    expect(heard.mock.calls.flat().sort()).toEqual(["agreed", "never", "radio c", "select c"]);
  });

  it("is not told when nobody has touched anything", () => {
    const Page = () => {
      Choices();
      Element("input", { value: "150", attrs: { type: "range", max: 100 }, on: { input: () => heard("slider") } });
      Element("select", { on: { change: () => heard("plain select") } }, () => {
        Element("option", { attrs: { value: "x", disabled: true }, text: "x" });
        Element("option", { attrs: { value: "y" }, text: "y" });
      });
    };
    receive(() => Page());
    takeOver(() => Page());
    expect(heard).not.toHaveBeenCalled();
  });

  it("follows the state after going back, because doing it again may do something", () => {
    visitBy("back_forward");
    receive(() => Choices());
    $("#agreed").checked = true;
    $("select").value = "c";
    takeOver(() => Choices());
    expect(heard).not.toHaveBeenCalled();
    expect([$("#agreed").checked, $("select").value]).toEqual([false, "b"]);
  });
});

describe("what the browser puts back after going back", () => {
  const Page = ({ known }: { known: string }) => {
    const text = remember(() => mutableStateOf(known));
    BasicTextField({ label: "Text", value: text.value, onValueChange: (next) => { text.value = next; } });
    Element("output", { text: text.value });
  };

  it("is taken over when it is a text", () => {
    visitBy("back_forward");
    receive(() => Page({ known: "" }));
    $("input").value = "half a letter";
    takeOver(() => Page({ known: "" }));
    expect([$("input").value, $("output").textContent]).toEqual(["half a letter", "half a letter"]);
  });

  it("gives way to a state that knows better", () => {
    visitBy("back_forward");
    receive(() => Page({ known: "" }));
    $("input").value = "old";
    takeOver(() => Page({ known: "from storage" }));
    expect([$("input").value, $("output").textContent]).toEqual(["from storage", "from storage"]);
  });

  it("is noticed as well when it only comes once the page is read to its end", async () => {
    visitBy("back_forward");
    vi.spyOn(document, "readyState", "get").mockReturnValue("interactive");
    receive(() => Page({ known: "" }));
    takeOver(() => Page({ known: "" }));
    $("input").value = "late";
    dispatchEvent(new Event("pageshow"));
    await vi.waitFor(() => expect($("output").textContent).toBe("late"));
    expect([$("input").value, $("output").textContent]).toEqual(["late", "late"]);
  });
});
