import { Element, Modifier, type Content } from "compose-typescript";
import { Text } from "../text.ts";
import type { Block } from "../content/blocks.ts";
import { LocalSite } from "../site.ts";
import { DocsColors, Type } from "../theme.ts";
import { Code, CodeHeader, codeFrame, needsScript } from "./code-block.ts";
import { SiteLink } from "./site-link.ts";

/** What runs, with its own font, so it looks like an app and not like part of the text. */
const Stage = (content: Content) => {
  Element("div", {
    attrs: { role: "group", "aria-label": "Live example" },
    modifier: Modifier.fillMaxWidth().padding({ horizontal: 16, vertical: 20 }).sm((m) => m.padding(24)).background(DocsColors.stage)
      .css({ isolation: "isolate", "border-bottom": `1px solid ${DocsColors.line}`, "min-width": "0", position: "relative" }),
  }, content);
};

/** A live example with the file that runs right below it. */
export const LiveExample = ({ id, tokens, runsAlone }: Extract<Block, { kind: "example" }>) => {
  const { id: site, examples } = LocalSite.current;
  const Example = examples[id];
  Element("figure", { modifier: codeFrame.attr("data-example", id) }, () => {
    Stage(() => {
      if (Example) Example();
      else Text(`There is no example "${id}".`, { style: Type.ui });
    });
    CodeHeader(`${id}.ts`, tokens, `the source of ${id}`, () => {
      if (runsAlone) PlaygroundLink(site === "framework" ? `/playground?example=${id}` : `framework:/playground?example=${site}/${id}`, id);
    });
    Code(tokens, `Source of ${id}`);
  });
};

const PlaygroundLink = (href: string, id: string) => {
  SiteLink({ href, contentDescription: `Open in the playground: ${id}`, modifier: needsScript.color(DocsColors.quiet).css({ "margin-inline-start": "auto", "text-decoration": "none", "white-space": "nowrap", "line-height": "44px" }).hover((m) => m.color(DocsColors.link)) },
    () => Text("Open in the playground", { style: Type.small, fontWeight: 500 }));
};
