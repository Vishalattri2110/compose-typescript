import { Modifier } from "compose-typescript";
import { BasicMarkdown, parseMarkdown } from "compose-typescript/markdown";

// On a page, do this in load(). Then the browser downloads no parser.
const article = parseMarkdown(`
### Water for the balcony

Once a day is enough, **early in the morning**. See [the plan](/docs/pages).

1. Fill the can
2. Wait until the water is warm

- [x] Tomatoes
- [ ] Basil, but only a little
`);

const SIZES = ["2rem", "1.5rem", "1.2rem", "1rem", "1rem", "1rem"];

const Article = () => {
  BasicMarkdown(article, {
    modifiers: {
      heading: ({ level }) =>
        Modifier.css({ "font-size": SIZES[level - 1], "font-weight": "700" }),
      paragraph: Modifier.padding({ vertical: 8 }),
      task: Modifier.css({ display: "flex", gap: "8px" }),
    },
  });
};
export default Article;
