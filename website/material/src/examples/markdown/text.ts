import { Markdown } from "compose-typescript/material/markdown";
import { parseMarkdown } from "compose-typescript/markdown";

// On a page, do this in load(). Then the browser downloads no parser.
const article = parseMarkdown(`
# Bread without kneading

It takes **a night**, but only *five minutes* of work.
Read [more](/components/typography).

- [x] Mix flour, water, salt, and a little yeast
- [ ] Wait until the next day

| Flour | Water | Hours |
|:--|--:|--:|
| Wheat | 350 g | 12 |
| Rye | 420 g | 16 |

> The dough is ready when it has doubled.

\`\`\`ts
const water = (flour: number) => flour * 0.7;
\`\`\`
`);

const Recipe = () => Markdown(article, { headingLevel: 3 });
export default Recipe;
