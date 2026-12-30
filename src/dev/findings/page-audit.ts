/**
 * Looks at the page itself now and then, when it has come to rest: for too much on it, for pictures, and for what keeps people out.
 * What it found goes away again when it is repaired or when another page is shown.
 */
import { watchRuntime } from "../runtime-watch.ts";
import { appPlaces, callsTo, groupOf, type AppCall, type AppPlaces } from "./app-places.ts";
import { findLowContrast } from "./contrast.ts";
import type { Finding, FindingStore } from "./finding-store.ts";
import { findLargeParts } from "./large-page.ts";
import { findNameless, findOddClicks } from "./operable.ts";
import { findPictures } from "./pictures.ts";
import { visitNow } from "./started-work.ts";

/** Something that a rule noticed at one element. */
export interface Spotted {
  /** Those with the same rule and the same line of the app become one finding. */
  rule: string;
  kind: Extract<Finding["kind"], "waste" | "access">;
  element: Element;
  /** Milliseconds, as a rough guess. */
  cost?: number;
  words(call: AppCall, count: number): string;
  advice: string;
  price?(all: readonly Spotted[]): string | undefined;
  /** Bytes that could be saved. */
  bytes?: number;
}
export interface AuditedPage {
  /** Everything in the body, in the order of the page. */
  elements: readonly Element[];
}
export type Rule = (page: AuditedPage) => Spotted[];

const RULES: Rule[] = [findLargeParts, findPictures, findNameless, findOddClicks, findLowContrast];
/** After the last thing that ran. */
const REST_MS = 1000;
/** Of the time, a tool may take this part at most. */
const SHARE = 0.03;

export interface PageAudit {
  /** For tests. */
  look(): Promise<void>;
  stop(): void;
  forget(): void;
}

export const watchPage = (findings: FindingStore, places: AppPlaces = appPlaces, rules: readonly Rule[] = RULES): PageAudit => {
  /** What was there the last time. Something that is only on its way, such as a color that fades, is not there twice. */
  let before = new Set<string>();
  let told = new Map<string, WeakRef<Element>[]>();
  let visit = visitNow();
  let version = 0;

  /** Returns whether something is new, so that it is worth looking again. */
  const look = async (): Promise<boolean> => {
    const startedAt = version;
    if (visit !== visitNow()) {
      visit = visitNow();
      forgetPage();
    }
    const page: AuditedPage = { elements: [...document.body.getElementsByTagName("*")] };
    const spotted = rules.flatMap((rule) => rule(page));
    const groups = new Map<string, { call: AppCall; all: Spotted[] }>();
    // Asked one after the other, since most of them have the same answer.
    for (const each of spotted) {
      const call = await places.callOf(callsTo(groupOf(each.element)));
      if (startedAt !== version) return false;
      if (!call) continue;
      const id = `page:${each.rule}:${call.place.name}`;
      const group = groups.get(id);
      if (group) group.all.push(each);
      else groups.set(id, { call, all: [each] });
    }
    for (const [id, { call, all }] of groups) {
      if (!before.has(id)) continue;
      const [first] = all;
      const g = groupOf(first.element);
      told.set(id, all.map(({ element }) => new WeakRef(element)));
      findings.put({
        id, kind: first.kind, cost: all.reduce((sum, { cost = 0 }) => sum + cost, 0), price: first.price?.(all), words: first.words(call, all.length), advice: first.advice,
        place: call.place, group: g ? new WeakRef(g) : undefined,
      });
    }
    for (const [id, elements] of told) {
      if (groups.has(id)) continue;
      // Contrast is only looked at where people are. What has been scrolled away is still wrong.
      if (id.startsWith("page:contrast:") && elements.some((element) => isOutOfView(element.deref()))) continue;
      told.delete(id);
      findings.remove(id);
    }
    const isNew = [...groups.keys()].some((id) => !before.has(id));
    before = new Set(groups.keys());
    return isNew;
  };
  const isOutOfView = (element: Element | undefined): boolean => {
    if (!element?.isConnected) return false;
    const { top, bottom } = element.getBoundingClientRect();
    return bottom < 0 || top > innerHeight;
  };
  const forgetPage = (): void => {
    for (const id of told.keys()) findings.remove(id);
    told = new Map();
    before = new Set();
  };

  let timer: ReturnType<typeof setTimeout> | null = null;
  let notBefore = 0;
  const plan = (): void => {
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      if (document.hidden) return;
      const at = performance.now();
      void look().then((isNew) => {
        const took = performance.now() - at;
        notBefore = performance.now() + took / SHARE;
        if (isNew) plan();
      }).catch((error: unknown) => {
        audit.stop();
        console.error("A part of the developer tools stopped.", error);
      });
    }, Math.max(REST_MS, notBefore - performance.now()));
  };
  const unwatch = watchRuntime({ pass: plan });
  const events = ["scroll", "resize", "load", "visibilitychange"];
  for (const type of events) addEventListener(type, plan, { capture: true, passive: true });
  const looks = new MutationObserver(plan);
  looks.observe(document.documentElement, { attributes: true });
  plan();

  const audit: PageAudit = {
    look: async () => void (await look()),
    stop() {
      unwatch();
      looks.disconnect();
      for (const type of events) removeEventListener(type, plan, { capture: true });
      clearTimeout(timer ?? undefined);
    },
    forget() {
      version++;
      forgetPage();
      plan();
    },
  };
  return audit;
};
