import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BasicSnackbarHost, BasicText, flushSync, LocalRouter, mutableStateOf, rememberDelayedVisible, renderComposable, SnackbarHostState, type Composition, type Content,
} from "../src/framework.ts";
import { rememberToday } from "../src/date/index.ts";
import { createEventStream, createRealtimeClient } from "../src/network/index.ts";
import type { AppRouter } from "../src/router/router.ts";
import { renderWithRouter } from "../src/testing/index.ts";

/** What gives a plain value has to run its reader again when it changes, as a State does. */
let app: Composition | null = null;
const show = (content: Content): (() => string) => {
  const box = document.body.appendChild(document.createElement("div"));
  app = renderComposable(box, content);
  return () => { flushSync(); return box.textContent!; };
};
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => {
  app?.dispose();
  app = null;
  document.body.innerHTML = "";
  vi.useRealTimers();
});

describe("a plain value that is read while composing", () => {
  it("follows rememberDelayedVisible()", () => {
    const isBusy = mutableStateOf(false);
    const text = show(() => { if (rememberDelayedVisible(isBusy.value, { delayMillis: 50 })) BasicText("wait"); });
    isBusy.value = true;
    expect(text()).toBe("");
    vi.advanceTimersByTime(60);
    expect(text()).toBe("wait");
  });

  it("follows rememberToday() past midnight", () => {
    vi.setSystemTime(new Date("2026-05-03T23:59:00Z"));
    const text = show(() => { const today = rememberToday("UTC"); BasicText(today ?? "not known"); });
    expect(text()).toBe("2026-05-03");
    vi.advanceTimersByTime(2 * 60_000);
    expect(text()).toBe("2026-05-04");
  });

  it("follows a SnackbarHostState", () => {
    const state = new SnackbarHostState();
    const text = show(() => { BasicText(state.visible ? `open: ${state.current?.text}` : "closed"); BasicSnackbarHost(state, {}, () => {}); });
    expect(text()).toBe("closed");
    state.show("Saved");
    expect(text()).toBe("open: Saved");
    state.dismiss();
    expect(text()).toBe("closed");
  });

  it("follows the connection of a RealtimeClient and an EventStream", () => {
    const socket = { close() {} } as unknown as WebSocket;
    const source = { close() {}, addEventListener() {} } as unknown as EventSource;
    const realtime = createRealtimeClient({ url: "/ws", createSocket: () => socket });
    const stream = createEventStream({ url: "/events", createSource: () => source });
    const text = show(() => BasicText(`${realtime.isConnected} ${stream.isConnected}`));
    realtime.connect();
    stream.connect();
    expect(text()).toBe("false false");
    socket.onopen!(new Event("open"));
    source.onopen!(new Event("open"));
    expect(text()).toBe("true true");
    realtime.disconnect();
    expect(text()).toBe("false true");
    stream.disconnect();
  });

  it("follows the router", () => {
    const { container, router, dispose } = renderWithRouter(() => BasicText(String(LocalRouter.current.isNavigating)));
    expect(container.textContent).toBe("false");
    (router as AppRouter)["navigating"].value = true;
    flushSync();
    expect(container.textContent).toBe("true");
    dispose();
  });
});
