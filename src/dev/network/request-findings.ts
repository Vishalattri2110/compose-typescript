/** Findings about requests: the same one twice at once, and one that waits for another without a reason. */
import type { FindingStore } from "../findings/finding-store.ts";
import { askServer, type Place } from "../panel/source-places.ts";
import type { ClientCall, ClientCalls, SentRequest } from "./client-calls.ts";
import { coverUrl } from "./cover.ts";
import { isTwice, isWaitingForNothing, type OrderedRequest } from "./request-order.ts";
import type { ServerRequest } from "./server-requests.ts";

/** As long as an answer is kept to compare it with the next request. Longer than the time that counts as "at once". */
const KEPT_MS = 200;

const TWICE_IN_BROWSER = "Ask once and hand the answer on, or give both { merge: true } or a cache.";
const TWICE_ON_SERVER = "Ask once, and hand the answer to whoever needs it.";
const WAITING = "Start both at the same time, with Promise.all().";
/** Shorter, and the same for everybody who reads it: without the site when it is this one. */
const nameOf = (url: string): string => coverUrl(url.startsWith(location.origin) ? url.slice(location.origin.length) : url);

export interface RequestFindings {
  /** What the dev server noticed about a request that belongs to this page. */
  addServer(request: ServerRequest): void;
  /** After an edit, the same lines may be reported again. */
  forget(): void;
}

export const watchRequests = (calls: ClientCalls, findings: FindingStore): RequestFindings => {
  /** Answers of the last moment, by the signal of the work that waited for them. */
  let done: { call: ClientCall; first: OrderedRequest & { answer: unknown } }[] = [];
  let counts = new Map<string, { times: number; ms: number }>();

  const orderedOf = ({ request, from }: SentRequest, to: number | null): OrderedRequest => ({ ...request, from, to });
  const report = async (id: string, words: string, advice: string, ms: number, place: () => Promise<Place | null>): Promise<void> => {
    const count = counts.get(id) ?? { times: 0, ms: 0 };
    counts.set(id, { times: count.times + 1, ms: count.ms + ms });
    if (count.times) return;
    const asked = counts;
    const found = await place();
    if (asked === counts) findings.put({ id, kind: "waste", cost: counts.get(id)!.ms, words, advice, place: found });
  };
  const placeOf = (call: ClientCall) => async (): Promise<Place | null> => (await askServer({ stacks: [call.stack()] }))?.stacks[0] ?? null;

  calls.onSent = (call, sent) => {
    if (call.pretended || sent.attempt > 1 || call.sent.length > 1) return;
    const second = orderedOf(sent, null);
    const twin = calls.all.find((other) => other !== call && other.outcome === "running" && other.sent[0] && !other.pretended && isTwice(orderedOf(other.sent[0], null), second));
    if (twin) void report(`twice:${second.url.split("?")[0]}`, `GET ${nameOf(second.url)} was asked twice at the same time.`, TWICE_IN_BROWSER, twin.sent[0].ms ?? 0, placeOf(call));
    const before = done.find(({ call: other, first }) => other.signal !== undefined && other.signal === call.signal && isWaitingForNothing(first, second));
    if (!before) return;
    const { first } = before;
    void report(`waiting:${first.url.split("?")[0]}:${second.url.split("?")[0]}`, `GET ${nameOf(second.url)} waited for GET ${nameOf(first.url)}, and probably did not have to.`, WAITING, first.to! - first.from, placeOf(call));
  };
  calls.onDone = (call, value) => {
    const last = call.sent.at(-1);
    if (!last || call.pretended || call.method !== "GET" || !call.signal) return;
    const entry = { call, first: { ...orderedOf(last, performance.now()), answer: value } };
    done.push(entry);
    setTimeout(() => { done = done.filter((other) => other !== entry); }, KEPT_MS);
  };

  return {
    addServer({ fetches, hints, parts, file, method, path }) {
      const where = parts.find(({ name }) => name !== "loadLayout()")?.name ?? `${method} ${path.split("?")[0]}`;
      const of = `${where}${file && parts.length ? ` of ${file}` : ""}`;
      for (const { kind, first, second, ms } of hints) {
        const [one, other] = [fetches[first], fetches[second]];
        const place = async (): Promise<Place | null> => other.places[0] ?? null;
        const id = `server:${kind}:${file}:${one.url.split("?")[0]}:${other.url.split("?")[0]}`;
        if (kind === "twice") void report(id, `${of} asked GET ${other.url} twice at the same time.`, TWICE_ON_SERVER, ms, place);
        else void report(id, `In ${of}, GET ${other.url} waited for GET ${one.url}, and probably did not have to.`, WAITING, ms, place);
      }
    },
    forget() {
      counts = new Map();
      done = [];
    },
  };
};
