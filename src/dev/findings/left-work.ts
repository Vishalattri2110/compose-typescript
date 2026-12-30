/** Of everything that was started, what goes on although nothing needs it anymore. */
import { visitNow, type StartedWork, type StartedWorkWatch, type WorkKind } from "./started-work.ts";

export interface LeftWork {
  /** The same line started all of them. */
  id: string;
  latest: StartedWork;
  count: number;
}

/** Something that is meant to live as long as the app is started once. A mistake leaves one more behind each time. */
const LEAST = 2;
/** Without knowing who started it, it takes more to be sure. */
const LEAST_VISITS = 3;
/** One timer more after the end is how a loop finds out that it is over. */
const ROUNDS: Partial<Record<WorkKind, number>> = { timer: 3, frame: 10 };

const OWN_FRAMES = /\/src\/dev\/findings\/started-work\.ts/;
/** The lines nearest to the start. Further away, the same line is reached in many ways. Requests often go through a client first. */
const lineOf = (work: StartedWork): string =>
  stackOf(work).split("\n").filter((line) => /:\d+/.test(line) && !OWN_FRAMES.test(line)).slice(0, work.kind === "request" ? 6 : 2).join("\n");

/** Reading a stack takes time, so it is done once, and only for what may be left. */
const stacks = new WeakMap<StartedWork, string>();
export const stackOf = (work: StartedWork): string => {
  let stack = stacks.get(work);
  if (stack === undefined) stacks.set(work, (stack = work.error.stack ?? ""));
  return stack;
};

/** `since` keeps for each piece of work when it was over, because what is about to end is not left. `isWaiting`: ask again a moment later. */
export const findLeftWork = (watch: StartedWorkWatch, since: WeakMap<StartedWork, number>, now: number, graceMs: number, least = LEAST): { left: LeftWork[]; isWaiting: boolean } => {
  const visit = visitNow();
  let isWaiting = false;
  const groups = new Map<string, { work: StartedWork[]; owners: Set<string>; visits: Set<string> }>();
  for (const work of watch.all) {
    if (!work.isGoingOn()) {
      (watch.all as Set<StartedWork>).delete(work);
      continue;
    }
    const isOver = watch.isOver(work);
    if (!isOver && (work.owner || work.visit === visit)) continue;
    if (work.rounds < (ROUNDS[work.kind] ?? 0)) continue;
    if (!since.has(work)) since.set(work, now);
    // A timer that starts itself again is a new one each time, and its rounds say enough.
    if (!work.rounds && now - since.get(work)! < graceMs) {
      isWaiting = true;
      continue;
    }
    const id = `${work.kind}:${lineOf(work)}`;
    const group = groups.get(id) ?? { work: [], owners: new Set(), visits: new Set() };
    groups.set(id, group);
    group.work.push(work);
    if (isOver) group.owners.add(work.ownerId!);
    group.visits.add(work.visit);
  }
  const left = [...groups].flatMap(([id, { work, owners, visits }]) =>
    (owners.size >= least || visits.size >= Math.max(LEAST_VISITS, least) ? [{ id, latest: work.at(-1)!, count: work.length }] : []));
  return { left, isWaiting };
};

const ONE: Record<WorkKind, [one: string, many: string]> = {
  interval: ["An interval", "intervals"], timer: ["A timer that starts itself again", "timers that start themselves again"], frame: ["A loop of requestAnimationFrame()", "loops of requestAnimationFrame()"],
  listener: ["A listener", "listeners"], request: ["A request", "requests"], connection: ["A connection", "connections"],
};
export const leftWords = ({ latest: { kind, detail, ownerName }, count }: LeftWork): string => {
  const [one, many] = ONE[kind];
  const what = `${count === 1 ? one : `${count} ${many}`}${kind === "listener" || kind === "interval" ? ` (${detail})` : kind === "request" || kind === "connection" ? ` to ${detail}` : ""}`;
  return ownerName ? `${what} of ${ownerName} ${count === 1 ? "goes" : "go"} on, although what started ${count === 1 ? "it" : "them"} is gone.` : `${what} ${count === 1 ? "goes" : "go"} on, started on pages that are gone.`;
};
export const LEFT_ADVICE: Record<WorkKind, string> = {
  interval: "Return a function that calls clearInterval() from the DisposableEffect, or call it in onCleared() of the ViewModel.",
  timer: "End the loop when signal.aborted is true, after every await.",
  frame: "Call cancelAnimationFrame() when the effect ends, or stop when signal.aborted is true.",
  listener: "Pass the signal of the effect along, as in addEventListener(type, listener, { signal }), or remove the listener when the effect ends.",
  request: "Pass the signal along, as in fetch(address, { signal }), so the browser drops the request.",
  connection: "Close it in the function that the DisposableEffect returns, or in onCleared() of the ViewModel.",
};
