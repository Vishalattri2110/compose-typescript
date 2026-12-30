import { randomFrom } from "./markdown-random.ts";

const WORDS = "the state of a screen is kept in one place and every part that reads it runs again when it changes so you do not have to tell the page what to do next".split(" ");

/** A long answer with everything that such answers have, always the same for the same seed. */
export const makeAnswer = (size: number, seed = 7): string => {
  const random = randomFrom(seed);
  const pick = (from: readonly string[]) => from[random(from.length)];
  const sentence = (length: number): string => {
    const words = Array.from({ length }, () => pick(WORDS));
    const put = (part: string) => { words[1 + random(length - 1)] = part; };
    put(`**${pick(WORDS)} ${pick(WORDS)}**`);
    put("`remember()`");
    if (!random(3)) put("[the guide](https://example.com/a?b=1&c=2)");
    if (!random(5)) put("*really*");
    if (!random(7)) put("https://example.com/bare");
    if (!random(6)) put("R&D");
    if (!random(6)) put("5 * 3 [1]");
    return `${words.join(" ")}.`;
  };
  const parts: string[] = [];
  for (let i = 1, length = 0; length < size; i++) {
    const part = [
      `## Part ${i}: ${sentence(4)}`, `${sentence(40)}\n${sentence(30)}`, `Some points:\n${Array.from({ length: 5 }, () => `- ${sentence(12)}\n  - ${sentence(8)}`).join("\n")}`,
      `\`\`\`ts\n${Array.from({ length: 12 }, (_, k) => `const value${k} = remember(() => mutableStateOf(${k})); // * _ [ ]`).join("\n")}\n\`\`\``,
      `| Name | What it does | Size |\n|---|:--|--:|\n${Array.from({ length: 6 }, (_, k) => `| \`x${k}\` | ${sentence(7)} | ${k} |`).join("\n")}`,
      `1. ${sentence(9)}\n2. ${sentence(9)}`, "---", `> ${sentence(15)}\n> ${sentence(10)}`, `- [x] ${sentence(5)}\n- [ ] ~~${sentence(4)}~~`,
    ].join("\n\n");
    parts.push(part);
    length += part.length + 2;
  }
  return parts.join("\n\n").slice(0, size);
};
export const inPieces = (text: string, size: number): string[] => Array.from({ length: Math.ceil(text.length / size) }, (_, i) => text.slice(i * size, (i + 1) * size));
