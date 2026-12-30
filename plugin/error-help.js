/**
 * What to do about errors whose cause is known. One sentence each, in words that people use in their own code.
 * The first match counts.
 */
const HELP = [
  [/can only be called inside a composable function/,
    "A composable such as Text was called in an event handler, in an effect, or outside of a composable: change state there instead, and let a composable show it."],
  [/^Recomposition does not stop\. (?:.* )?\w*Effect in \w+ writes/,
    "An effect changes state that starts it again: leave that state out of its keys, or change it only when the new value is another one."],
  [/^Recomposition does not stop/,
    "A composable changes state that it also reads, so every run causes the next one: change that state in an event handler or in an effect."],
  [/^Modifier conditions .*cannot be nested/,
    "Write conditions such as hover() and focus() next to each other instead of inside each other."],
  [/^launch\(\) cannot be called while composing/,
    "The body of a composable runs again and again: start the work in an event handler, or in a LaunchedEffect."],
];

export const helpFor = (message) => HELP.find(([pattern]) => pattern.test(message))?.[1] ?? null;
