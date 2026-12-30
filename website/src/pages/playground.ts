import { Column, Element, Modifier, lazyComposable } from "compose-typescript";
import { HEADER_HEIGHT } from "../../shared/layout/sizes.ts";
import { Text } from "../../shared/text.ts";
import { DocsColors, Type, Width } from "../../shared/theme.ts";
import { OWN_PAGES } from "../own-pages.ts";

/** A file of its own: every page has a link to this one, and fetches its code early. */
const Workbench = lazyComposable(() => import("../../shared/playground/workbench.ts"), { placeholder: () => Element("div", { modifier: Modifier.weight(1) }) });

const PAGE = OWN_PAGES["/playground"];
export const meta = { title: `${PAGE.title} | Compose TypeScript`, description: PAGE.description };

const PlaygroundPage = () => {
  Column({
    as: "article", horizontalAlignment: "stretch",
    modifier: Modifier.fillMaxWidth().padding({ horizontal: 16, vertical: 16 }).css({ gap: "14px", "min-height": `calc(100dvh - ${HEADER_HEIGHT}px)` })
      // As high as the screen, so the editor and the result scroll and not the page.
      .md((m) => m.padding({ horizontal: 24 }).css({ height: `max(40rem, calc(100dvh - ${HEADER_HEIGHT}px))` })),
  }, () => {
    Element("header", {}, () => {
      Text(PAGE.title, { as: "h1", style: Type.section });
      Text("Write a composable and see it run. A link holds the whole program.", { as: "p", style: Type.ui, color: DocsColors.quiet, modifier: Modifier.widthIn({ max: Width.figure }).padding({ top: 4 }) });
    });
    Workbench();
  });
};
export default PlaygroundPage;
