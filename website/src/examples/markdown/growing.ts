import {
  Arrangement, Column, mutableStateOf, remember, rememberCoroutineScope,
} from "compose-typescript";
import { Button, Text } from "compose-typescript/ui";
import { Markdown } from "compose-typescript/ui/markdown";
import { rememberMarkdown } from "compose-typescript/markdown";

const ANSWER = `Water them **early in the morning**, for two reasons:

- The ground is *cool*, so less of it is lost
- Leaves dry before the night, see [the guide](/docs/pages)

| Plant | How often |
|---|---|
| Tomatoes | Every day |
| Basil | Every second day |

\`\`\`ts
const isThirsty = (days: number) => days > 1;
\`\`\`
`;

const Growing = () => {
  const length = remember(() => mutableStateOf(ANSWER.length));
  const scope = rememberCoroutineScope();
  const isGrowing = length.value < ANSWER.length;

  const answerAgain = () =>
    scope.launch(async (signal) => {
      for (length.value = 0; length.value < ANSWER.length; length.value += 6) {
        await new Promise((resolve) => setTimeout(resolve, 40));
        if (signal.aborted) return;
      }
    });

  Column({ verticalArrangement: Arrangement.spacedBy(16) }, () => {
    Button({ onClick: answerAgain, enabled: !isGrowing }, () => Text("Ask again"));
    Markdown(rememberMarkdown(ANSWER.slice(0, length.value), { isGrowing }));
  });
};
export default Growing;
