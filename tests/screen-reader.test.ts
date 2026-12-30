import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CompositionLocalProvider, Element, flushSync, mutableStateOf, renderComposable, type Composition, type Content } from "../src/framework.ts";
import { BulletList, Carousel, Checkbox, NavigationBarItem, NumberStepper, RadioGroup, Switch, Tabs } from "../src/ui/index.ts";
import { Checkbox as MaterialCheckbox, List, NumberField, TransferList } from "../src/material/index.ts";
import { DatePicker } from "../src/ui/date/index.ts";
import { DateCalendar } from "../src/material/date/index.ts";
import { LocalDateLabels, type LocalDate } from "../src/date/index.ts";
import { LocalLocale } from "../src/i18n/locale.ts";
import { ImageCropper } from "../src/ui/image/index.ts";
import { rememberSettledWords } from "../src/building-blocks/index.ts";
import { ImageCropperState } from "../src/image/index.ts";
import { LABELS } from "./date-labels.ts";

let app: Composition | undefined;
beforeEach(() => { document.body.innerHTML = ""; });
afterEach(() => { app?.dispose(); app = undefined; vi.useRealTimers(); });
const show = (content: Content) => {
  const box = document.createElement("div");
  document.body.append(box);
  app = renderComposable(box, content);
};
const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)];

describe("a choice that is required", () => {
  const checked = mutableStateOf(false);
  const change = (on: boolean) => { checked.value = on; };
  const kinds: [string, Content][] = [
    ["Checkbox", () => Checkbox({ label: "Rules", required: true, checked: checked.value, onCheckedChange: change })],
    ["Checkbox of Compose Material", () => MaterialCheckbox({ contentDescription: "Rules", required: true, checked: checked.value, onCheckedChange: change })],
    ["Switch", () => Switch({ label: "Rules", required: true, checked: checked.value, onCheckedChange: change })],
    ["RadioGroup", () => RadioGroup({ label: "Hour", required: true, value: "", onValueChange: () => {}, options: [{ value: "10", label: "10:00" }] })],
  ];
  for (const [name, draw] of kinds) {
    it(`is not called invalid before anybody could choose: ${name}`, () => {
      show(draw);
      expect($("input").getAttribute("aria-invalid")).toBe("false");
      expect($<HTMLInputElement>("input").required).toBe(true);
    });
  }

  it("is invalid once it has an error", () => {
    show(() => Checkbox({ label: "Rules", required: true, checked: false, onCheckedChange: change, error: "Read them first." }));
    expect($("input").getAttribute("aria-invalid")).toBe("true");
  });
});

describe("a calendar", () => {
  const inApp = (content: Content) => () => CompositionLocalProvider([LocalDateLabels.provides(LABELS), LocalLocale.provides("en-US")], content);
  const press = (key: string) => {
    document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
    flushSync();
  };
  const said = () => $("[role=status]").textContent;
  const kinds: [string, Content][] = [
    ["DatePicker", () => DatePicker({ label: "Day", value: "2026-12-24" as LocalDate, onValueChange: () => {} })],
    ["DateCalendar", () => DateCalendar({ contentDescription: "Day", value: "2026-12-24" as LocalDate, onValueChange: () => {} })],
  ];
  for (const [name, draw] of kinds) {
    it(`leaves the month to the day that gets the focus: ${name}`, () => {
      vi.useFakeTimers({ now: new Date("2026-12-26T05:00:00Z") });
      show(inApp(draw));
      flushSync();
      $("td[tabindex='0']").focus();
      press("PageDown");
      expect(document.activeElement!.getAttribute("aria-label")).toBe("Sunday, January 24, 2027");
      expect(said()).toBe("");
      // The button keeps the focus, so here nothing else says it.
      all("button").find((x) => x.getAttribute("aria-label") === LABELS.nextMonth)!.click();
      flushSync();
      expect(said()).toBe("February 2027");
    });
  }

  it("hides the rows that are only room for longer months", () => {
    vi.useFakeTimers({ now: new Date("2026-12-26T05:00:00Z") });
    show(inApp(kinds[0][1]));
    flushSync();
    expect(all("tbody tr").map((row) => row.getAttribute("aria-hidden"))).toEqual([null, null, null, null, null, "true"]);
  });
});

it("ImageCropper takes the arrow keys from screen readers, which otherwise keep them", () => {
  show(() => ImageCropper({
    state: new ImageCropperState(), src: "hills.jpg", labels: { area: "Part to keep", hint: "Arrow keys move", zoom: "Zoom", rotateLeft: "Left", rotateRight: "Right", reset: "Reset", failed: "Failed" },
  }));
  expect($("[aria-label='Part to keep']").getAttribute("role")).toBe("application");
});

it("TransferList says its helper text on the lists, because its frame has no name", () => {
  show(() => TransferList({ options: [{ id: 1, label: "Saw" }], value: [], onValueChange: () => {}, labels: { available: "All", chosen: "Mine" }, helperText: "Until Friday" }));
  for (const list of all("[role=listbox]")) expect(document.getElementById(list.getAttribute("aria-describedby")!)!.textContent).toBe("Until Friday");
  expect(all("[role=listbox]")).toHaveLength(2);
  expect($("[role=group]")).toBeNull();
});

describe("a place that is only an icon", () => {
  const icon = () => Element("i");
  const tabs = [{ id: "a", label: "Home", icon }];
  const kinds: [string, Content][] = [
    ["Tabs", () => Tabs({ label: "Pages", tabs, selected: "a", onSelect: () => {}, hideLabels: true }, () => {})],
    ["NavigationBarItem", () => NavigationBarItem({ label: "Home", icon, onClick: () => {}, labelVisibility: "never" })],
  ];
  for (const [name, draw] of kinds) {
    it(`is not described with its own name: ${name}`, () => {
      show(draw);
      const place = $("[aria-label=Home]");
      expect(place.hasAttribute("title")).toBe(false);
      expect(place.querySelector("[title=Home]")!.getAttribute("aria-hidden")).toBe("true");
    });
  }
});

it("a number says its unit, which is only next to it", () => {
  show(() => {
    NumberStepper({ label: "Rice", value: 1.5, onValueChange: () => {}, suffix: "kg", locale: "de" });
    NumberField({ label: "Weight", value: 2.5, onValueChange: () => {}, endAdornment: "kg", locale: "en" });
    NumberStepper({ label: "Pieces", value: 2, onValueChange: () => {}, locale: "en" });
  });
  expect(all("[role=spinbutton]").map((x) => x.getAttribute("aria-valuetext"))).toEqual(["1,5 kg", "2.5 kg", null]);
});

it("the number of results is said at once, and while somebody types only the last one", () => {
  vi.useFakeTimers();
  const words = mutableStateOf("");
  show(() => Element("p", { text: rememberSettledWords(words.value) }));
  const after = (next: string, ms: number) => {
    words.value = next;
    flushSync();
    vi.advanceTimersByTime(ms);
    flushSync();
    return $("p").textContent;
  };
  expect([after("64 rows", 0), after("36 rows", 200), after("15 rows", 200), after("15 rows", 300)]).toEqual(["64 rows", "64 rows", "64 rows", "15 rows"]);
  expect(after("", 0)).toBe("");
});

it("lists stay lists in Safari, which looks for markers, and a named <div> gets a role to go with its name", () => {
  const item = () => Element("li", { text: "a" });
  show(() => {
    BulletList({ marker: "none" }, item);
    BulletList(item);
    Carousel({ label: "Days", items: ["Monday"], itemKey: (x) => x, previousLabel: "Back", nextLabel: "On" }, (x) => Element("p", { text: x }));
    List({ as: "div", contentDescription: "Start" }, () => {});
    List({ as: "div" }, () => {});
  });
  expect(all("ul").map((x) => x.getAttribute("role"))).toEqual(["list", null, "list"]);
  expect($("[aria-label=Start]").getAttribute("role")).toBe("group");
  expect(all("div[role=group]")).toHaveLength(1);
});
