/** Starts everything that the tab "Network" needs from the first request on. The tab itself is fetched when somebody opens it. */
import { observeData } from "../../app/load-observer.ts";
import { observeNetwork } from "../../network/network-observer.ts";
import type { FindingStore } from "../findings/finding-store.ts";
import { isSidePage } from "../stage/link.ts";
import { createClientCalls, type ClientCalls } from "./client-calls.ts";
import { createLoadedData, type LoadedData } from "./loaded-data.ts";
import { isPretendedFailure, watchPretend } from "./pretend.ts";
import { showPretendSign } from "./pretend-sign.ts";
import { createRealtimeLog, type RealtimeLog } from "./realtime-log.ts";
import { watchRequests } from "./request-findings.ts";
import { createServerRequests, type ServerRequests } from "./server-requests.ts";
import { watchScopes } from "./who-asked.ts";

export interface NetworkNotes {
  calls: ClientCalls;
  realtime: RealtimeLog;
  server: ServerRequests;
  data: LoadedData;
}
export interface NetworkWatch extends NetworkNotes {
  /** After an edit, findings are looked for anew. */
  forget(): void;
  stop(): void;
}

const pathHere = (): string => {
  const { BASE_URL } = import.meta.env;
  return location.pathname.startsWith(BASE_URL) ? `/${location.pathname.slice(BASE_URL.length)}` : location.pathname;
};

export const watchNetwork = (findings: FindingStore): NetworkWatch => {
  const realtime = createRealtimeLog();
  const calls = createClientCalls(realtime.add);
  const server = createServerRequests();
  const data = createLoadedData(findings);
  const requests = watchRequests(calls, findings);
  // Every tab hears about every request, but only its own are its business.
  server.onDone = (request) => { if (request.page === pathHere()) requests.addServer(request); };
  observeNetwork(calls);
  observeData(data);
  const stops = [watchScopes(), watchPretend(), isSidePage() ? () => {} : showPretendSign(), () => observeNetwork(null), () => observeData(null)];
  return {
    calls, realtime, server, data,
    forget() {
      requests.forget();
      data.forget();
    },
    stop: () => { for (const stop of stops) stop(); },
  };
};

/** Somebody wanted to see that error, so it is no finding. */
export const withoutPretended = (findings: FindingStore): FindingStore => ({
  get all() { return findings.all; },
  put(finding) { if (finding.kind !== "error" || !isPretendedFailure(finding.words)) findings.put(finding); },
  remove: findings.remove, clear: findings.clear, onChange: findings.onChange,
});
