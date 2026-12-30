import type { ColorMode } from "../../style/color-mode.ts";
import { currentRegistry } from "../../style/css-registry.ts";
import { themeChoices } from "../../style/theme/theme-choices.ts";
import type { PageSwitch } from "../stage/link.ts";
import { changeColorMode, changePage, colorMode } from "./page-changes.ts";
import { readSaved } from "./saved.ts";

const capitalized = (text: string): string => text[0].toUpperCase() + text.slice(1);

/** How the page would look for others. In the bar above the page, or in the tab "Page" while the page has no frame. */
export const pageSwitches = (onChanged: () => void): PageSwitch[] => {
  const { text, isRightToLeft, choices = {} } = readSaved().page;
  const after = (work: () => void) => {
    work();
    onChanged();
  };
  return [
    {
      id: "colors", label: "Colors", options: [["system", "As the system"], ["light", "Light"], ["dark", "Dark"]], value: colorMode(),
      change: (mode) => after(() => changeColorMode(mode as ColorMode)),
    },
    {
      id: "text", label: "Text size", options: [["", "As the browser"], ["150", "150%"], ["200", "200%"]], value: text ? String(text) : "",
      change: (size) => after(() => changePage({ text: Number(size) || undefined })),
    },
    {
      id: "direction", label: "Direction", options: [["", "As the page"], ["rtl", "Right to left"]], value: isRightToLeft ? "rtl" : "",
      change: (direction) => after(() => changePage({ isRightToLeft: direction === "rtl" })),
    },
    ...themeChoices().filter(({ theme }) => currentRegistry().themes.has(theme)).map(({ theme, name, options }): PageSwitch => ({
      id: `choice:${theme}:${name}`, label: capitalized(name), options: [["", "As the app"], ...Object.keys(options).map((option) => [option, capitalized(option)] as const)],
      value: choices[`${theme}:${name}`] ?? "", change: (option) => after(() => changePage({ choices: { ...choices, [`${theme}:${name}`]: option } })),
    })),
  ];
};
