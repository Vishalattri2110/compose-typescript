import { Element, Link, Modifier } from "compose-typescript";
import { BasicMarkdown, headingsOf, parseMarkdown } from "compose-typescript/markdown";

const text = parseMarkdown(
  `### Before you go

Call [the harbor](tel:+123456) and look at [the weather](https://example.com).

### On board

> Life jackets are below the bench.
`,
  { idPrefix: "trip-" },
);

const Contents = () =>
  Element("ul", {}, () => {
    for (const { id, text: title } of headingsOf(text)) {
      Element("li", {}, () =>
        Link({ href: `#${id}` }, () => Element("span", { text: title })),
      );
    }
  });

const Trip = () => {
  Contents();
  BasicMarkdown(text, {
    components: {
      // Other websites open in a tab of their own.
      link: ({ href }, content) =>
        Link({ href, newTab: href.startsWith("https:") }, content),
      quote: (_quote, content) =>
        Element("aside", { modifier: Modifier.padding(12).border(1, "gray") }, content),
    },
  });
};
export default Trip;
