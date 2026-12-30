import { DisposableEffect } from "../../runtime/effects.ts";
import { remember } from "../../runtime/remember.ts";
import { mutableStateOf } from "../../runtime/state.ts";

/** Longer than between two letters. */
const PAUSE = 500;

/**
 * For the number of results while somebody types: the first words at once, and what follows after a pause. Screen readers would
 * otherwise say "64 results", "36 results", and "15 results" one after the other, long after the last one is true.
 */
export const rememberSettledWords = (words: string): string => {
  const settled = remember(() => mutableStateOf(words));
  DisposableEffect(words, () => {
    if (!words || !settled.value) {
      settled.value = words;
      return;
    }
    const timer = setTimeout(() => { settled.value = words; }, PAUSE);
    return () => clearTimeout(timer);
  });
  return settled.value;
};
