import { askServer, type Place, type Questions, type SourceFile, type StackPlace } from "../panel/source-places.ts";
import type { StateHome } from "../panel/state-names.ts";
import type { Around, LoopStep } from "./loop-trace.ts";

/** What only the dev server knows. Before it has answered, the sentence does without. */
export interface KnownPlaces {
  files: Record<string, SourceFile>;
  /** By key of the call that remembers a state. */
  variables: ReadonlyMap<string, string | null>;
  /** By stack. */
  places: ReadonlyMap<string, StackPlace | null>;
}
const NOTHING: KnownPlaces = { files: {}, variables: new Map(), places: new Map() };

/** The composable that people wrote. In front of it stands the effect in which something happens. */
export const nameAround = (around: Around, { files }: KnownPlaces = NOTHING): string => {
  const own = around.find(({ file, isHot }) => (file && files[file] ? files[file].origin === "app" : isHot)) ?? around.find(({ name }) => name !== "(content)" && !name.endsWith("Effect"));
  const effect = around.find(({ name }) => name.endsWith("Effect"));
  const isInside = effect && own && around.indexOf(effect) < around.indexOf(own);
  return [isInside && effect.name, own?.name].filter(Boolean).join(" in ") || (effect?.name ?? "A composable");
};

/** `total` in `total.value++`, for a state that no composable remembers. */
const WRITE = /([\w$]+)\.value\s*(?:\+\+|--|(?:[-+*/%&|^]|\*\*|<<|>>|\?\?|&&|\|\|)?=(?!=))|(?:\+\+|--)(?:[\w$]+\.)*([\w$]+)\.value/;
export const stateName = (home: StateHome | null, line: string | undefined, { variables }: KnownPlaces): string => {
  const start = home?.call ? variables.get(home.call) : null;
  const known = home && [start && !/^[[{]/.test(start) ? start : null, ...home.path].filter(Boolean).join(".");
  if (known) return `\`${known}\``;
  const [, after, before] = WRITE.exec(line ?? "") ?? [];
  return after || before ? `\`${after || before}\`` : "a state";
};
const capital = (text: string): string => text[0].toUpperCase() + text.slice(1);
const lineName = ({ name }: Place): string => name.replace(/:\d+$/, "");

/** "CartPage writes `total` in line 12, and reads it in line 9 of src/pages/cart.ts." */
export const loopWords = (steps: readonly LoopStep[], known: KnownPlaces = NOTHING): string => {
  const placeOf = (stack: string | null): StackPlace | null => (stack ? (known.places.get(stack) ?? null) : null);
  const all = steps.flatMap(({ writtenAt, readAt }) => [placeOf(writtenAt), placeOf(readAt)]).filter((place) => place !== null);
  // With everything in one file, its name comes once, at the end.
  const isOneFile = all.length > 1 && all.every(({ file }) => file === all[0].file);
  const at = (place: Place | null): string => (!place ? "" : isOneFile ? ` in line ${place.line}` : ` in ${lineName(place)}`);
  const sentences = steps.map(({ writer, home, writtenAt, reader, readAt }) => {
    const [written, read] = [placeOf(writtenAt), placeOf(readAt)];
    const state = stateName(home, written?.text, known);
    const [from, to] = [writer && nameAround(writer, known), nameAround(reader, known)];
    const start = from ? `${from} writes ${state}${at(written)}` : `${capital(state)} is written${at(written)}`;
    return `${start}, and ${from === to ? "" : `${to} `}reads it${at(read)}`;
  });
  return sentences.length ? `${sentences.join(". ")}${isOneFile ? ` of ${all[0].name.replace(/:\d+:\d+$/, "")}` : ""}.` : "";
};

/** The same with names and lines, and the line to look at first. */
export const describeLoop = async (steps: readonly LoopStep[]): Promise<{ known: KnownPlaces; words: string; place: Place | null }> => {
  const calls = [...new Set(steps.flatMap(({ home }) => home?.call ?? []))];
  const stacks = [...new Set(steps.flatMap(({ writtenAt, readAt }) => (readAt ? [writtenAt, readAt] : [writtenAt])))];
  const question: Questions = { files: true, calls, stacks };
  const answer = await askServer(question);
  const known: KnownPlaces = {
    files: answer?.files ?? {},
    variables: new Map(calls.map((call, i) => [call, answer?.calls[i]?.variable ?? null])),
    places: new Map(stacks.map((stack, i) => [stack, answer?.stacks[i] ?? null])),
  };
  const places = steps.map(({ writtenAt }) => known.places.get(writtenAt));
  return { known, words: loopWords(steps, known), place: places.find((place) => place) ?? null };
};
