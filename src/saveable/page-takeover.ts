/** Waits for the moment when the browser has taken over finished HTML. Until then a page has to show the same as the server did. */
let waiting: (() => void)[] | null = [];

/** Also asked before the app starts, by files that run earlier than it does. */
const hasFinishedHtml = (): boolean =>
  document.getElementById("compose-typescript-data") !== null && Boolean(document.getElementById("app")?.childElementCount);

/** Runs at once when there is nothing to take over. */
export const whenTakenOver = (action: () => void): void => {
  if (waiting && hasFinishedHtml()) waiting.push(action);
  else action();
};
export const noteTakenOver = (): void => {
  const actions = waiting ?? [];
  waiting = null;
  for (const action of actions) action();
};
