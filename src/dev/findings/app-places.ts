/** The line of the app that a composable or an element comes from: the nearest call in the app, or for a page, where it is written. */
import type { Group } from "../../runtime/composer.ts";
import { makerOf } from "../../runtime/failures.ts";
import { definitionFile, isComposable, nameOf } from "../panel/composables.ts";
import { askServer, type Place, type SourceFile } from "../panel/source-places.ts";

/** A call as plain data, because groups that left the page must not be kept. */
export interface Call {
  key: string;
  /** What is called. */
  name: string;
  /** Where that is written, as the first part of its keys. */
  writtenIn: string | null;
}
export interface AppCall extends Call {
  place: Place;
  /** The composable whose code has the call. Null for one that has no name, such as a callback. */
  inside: string | null;
}

const MAX_CALLS = 24;
/** The calls that lead to a group, the nearest first. */
export const callsTo = (from: Group | null | undefined): Call[] => {
  const calls: Call[] = [];
  for (let g = from; g && calls.length < MAX_CALLS; g = g.parent) if (isComposable(g)) calls.push({ key: String(g.key), name: nameOf(g), writtenIn: definitionFile(g) });
  return calls;
};
/** The group that made an element, or the element around one that was made in another way. */
export const groupOf = (element: Element | null): Group | null => {
  for (let at = element; at; at = at.parentElement) {
    const maker = makerOf(at);
    if (maker) return maker;
  }
  return null;
};

export const fileOf = ({ key }: Call): string => key.split(":")[0];

export interface AppPlaces {
  /** Null when no line of the app leads there. */
  callOf(calls: readonly Call[]): Promise<AppCall | null>;
  /** Of the first part of a key. */
  originOf(file: string): Promise<SourceFile["origin"] | undefined>;
  stack(stack: string): Promise<Place | null>;
  /** After an edit, lines are somewhere else. */
  forget(): void;
}

export const createAppPlaces = (): AppPlaces => {
  let files: Record<string, SourceFile> = {};
  let loading: Promise<void> | null = null;
  const missing = new Set<string>();
  const calls = new Map<string, Promise<Place | null>>();
  const stacks = new Map<string, Promise<Place | null>>();

  const originOf: AppPlaces["originOf"] = async (file) => {
    if (files[file] || missing.has(file)) return files[file]?.origin;
    loading ??= askServer({ files: true }).then((answer) => {
      loading = null;
      files = answer?.files ?? files;
    });
    await loading;
    // A page that was just opened brings files along, so each is asked for once.
    const found = files[file] as SourceFile | undefined;
    if (!found) missing.add(file);
    return found?.origin;
  };
  const kept = (known: Map<string, Promise<Place | null>>, id: string, ask: () => Promise<Place | null>): Promise<Place | null> => {
    let answer = known.get(id);
    if (!answer) known.set(id, (answer = ask()));
    return answer;
  };

  return {
    originOf,
    async callOf(to) {
      for (const [i, call] of to.entries()) {
        const { key, name, writtenIn } = call;
        if ((await originOf(fileOf(call))) !== "app") {
          // The framework calls pages and layouts.
          if (!writtenIn || !/^[A-Z]/.test(name) || (await originOf(writtenIn)) !== "app") continue;
          const place = await kept(calls, `${writtenIn}|${name}`, async () => (await askServer({ definitions: [{ file: writtenIn, name }] }))?.definitions[0] ?? null);
          return place && { ...call, place, inside: null };
        }
        const place = await kept(calls, key, async () => (await askServer({ calls: [key] }))?.calls[0]?.place ?? null);
        if (!place) return null;
        return { ...call, place, inside: to.slice(i + 1).find(({ name, writtenIn }) => writtenIn === fileOf(call) && /^[A-Z]/.test(name))?.name ?? null };
      }
      return null;
    },
    stack: (stack) => kept(stacks, stack, async () => (await askServer({ stacks: [stack] }))?.stacks[0] ?? null),
    forget() {
      files = {};
      for (const known of [missing, calls, stacks]) known.clear();
    },
  };
};
/** Shared by everything that looks for findings. */
export const appPlaces = createAppPlaces();
