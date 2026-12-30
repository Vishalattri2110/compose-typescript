import { CompositionLocalProvider, LocalRouter, renderComposable, setColorMode, type Content } from "compose-typescript";
import { renderWithRouter } from "compose-typescript/testing";
import type { FrameMessage, PageMessage, Start } from "../messages.ts";
import { installBrowserParts } from "./browser-parts.ts";
import { installConsole } from "./console.ts";
import { installGuard } from "./guard.ts";
import { placeOf, PROGRAM, setProgramAddress } from "./place.ts";
import { showValue } from "./show-value.ts";

const MAX_ERRORS = 20;

/** Runs the program inside the frame. The frame calls it, see frame-document.ts. */
export const start = async (port: MessagePort, { mode }: Start, urls: Record<string, string>): Promise<void> => {
  // The program shares this page and may change everything in it, also what a message looks like. So the page around it believes nothing.
  const send = (message: FrameMessage) => port.postMessage(message);
  setProgramAddress(urls[PROGRAM]);

  const told = new WeakSet<object>();
  let count = 0;
  const sendError = (error: unknown) => {
    // One that comes with every frame of an animation would come forever.
    if (count++ >= MAX_ERRORS) return;
    if (typeof error === "object" && error !== null) {
      if (told.has(error)) return;
      told.add(error);
    }
    send({ kind: "error", message: showValue(error), ...placeOf(error) });
  };
  addEventListener("error", (event) => {
    // A picture that is not there has no error.
    if (event instanceof ErrorEvent) sendError(event.error ?? event.message);
  });
  addEventListener("unhandledrejection", (event) => sendError(event.reason));

  const note = installConsole(send);
  installBrowserParts(note);
  installGuard((message, place) => send({ kind: "stopped", message, ...place }));
  port.onmessage = ({ data }: MessageEvent<PageMessage>) => {
    if (data.kind === "ask") send({ kind: "answer" });
    else setColorMode(data.mode);
  };
  setColorMode(mode);

  try {
    // Parts that the framework fetches when it needs them have to be here before the program, see frame-document.ts.
    await Promise.all(Object.keys(urls).filter((name) => name.endsWith(".js")).map((name) => import(/* @vite-ignore */ name)));
    const { default: Program } = (await import(/* @vite-ignore */ PROGRAM)) as { default: Content };
    if (typeof Program !== "function") throw new Error("The default export has to be a composable, such as const App = () => { ... }");
    const root = document.body.appendChild(document.createElement("div"));
    root.id = "root";
    // Links and dialogs ask for a router. This one knows no pages.
    const { router } = renderWithRouter(() => {});
    renderComposable(root, () => CompositionLocalProvider([LocalRouter.provides(router)], () => Program()));
    send({ kind: "ready" });
  } catch (error) {
    sendError(error);
  }
};
